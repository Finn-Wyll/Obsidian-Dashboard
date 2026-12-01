import SwiftUI

/// Where the day starts: jot something down, open today's note, tick off
/// what's due, and get back to recent pages.
struct TodayView: View {
  @EnvironmentObject private var engine: Engine
  @EnvironmentObject private var nav: Navigator
  @Environment(\.theme) private var theme
  @State private var data: TodayData?
  @State private var settings = false
  @State private var templates: [TemplateItem] = []

  var body: some View {
    List {
      Section {
        JotField()
      }
      .themedRow(theme)

      if let data {
        Section {
          Button {
            Task {
              if let path = try? await engine.call("openDaily", as: String.self) { nav.push(.page(path)) }
            }
          } label: {
            DailyCard(daily: data.daily)
          }
          .buttonStyle(.plain)
        }
        .themedRow(theme)

        if !data.due.isEmpty {
          Section {
            ForEach(data.due) { task in
              TaskRow(task: task, showPage: true)
            }
          } header: {
            HStack {
              Text(theme.title("Due Today"))
              Spacer()
              Button("All Tasks") { nav.tab = .tasks }
                .font(.footnote.weight(.semibold))
                .textCase(nil)
            }
          }
          .themedRow(theme)
        }

        if !data.recent.isEmpty {
          Section(theme.title("Jump Back In")) {
            ScrollView(.horizontal) {
              LazyHStack(spacing: 12) {
                ForEach(data.recent) { page in
                  NavigationLink(value: Route.page(page.path)) {
                    RecentCard(page: page)
                  }
                  .buttonStyle(.plain)
                }
              }
              .scrollTargetLayout()
              .padding(.horizontal, 16)
              .padding(.vertical, 4)
            }
            .scrollTargetBehavior(.viewAligned)
            .scrollIndicators(.hidden)
            .listRowInsets(EdgeInsets())
            .listRowBackground(Color.clear)
          }
        }

        if !data.bookmarks.isEmpty {
          Section(theme.title("Bookmarks")) {
            ForEach(data.bookmarks) { mark in
              NavigationLink(value: mark.kind == "folder" ? Route.folder(mark.path) : Route.page(mark.path)) {
                Label {
                  Text(mark.title)
                } icon: {
                  Image(systemName: mark.kind == "folder" ? theme.icon(.folder) : theme.icon(.bookmark)).foregroundStyle(.tint)
                }
              }
            }
          }
          .themedRow(theme)
        }
      }
    }
    .listStyle(.insetGrouped)
    .listSectionSpacing(.compact)
    .themedList(theme)
    .navigationTitle(theme.title("Today"))
    .toolbar {
      ToolbarItem(placement: .topBarLeading) {
        VaultButton { nav.showVaults = true }
      }
      ToolbarItem(placement: .topBarTrailing) {
        Button {
          settings = true
        } label: {
          Image(systemName: "gearshape")
        }
        .accessibilityLabel("Settings")
      }
      ToolbarItem(placement: .topBarTrailing) {
        NewPageMenu(folder: "", templates: templates)
      }
    }
    .fullScreenCover(isPresented: $nav.showVaults) { VaultSwitcher(closable: true) }
    .overlay { if data == nil { ProgressView() } }
    .refreshable { await engine.run("rescan") }
    .task(id: engine.revision) {
      data = try? await engine.call("today", as: TodayData.self)
      if !PreviewSignal.waitsForPage && !nav.showVaults { PreviewSignal.ready() }
      templates = (try? await engine.call("templates", as: [TemplateItem].self)) ?? []
    }
    .sheet(isPresented: $settings) { SettingsView() }
  }
}

/// "Jot something down": a line (or a to-do) appended to today's note.
struct JotField: View {
  @EnvironmentObject private var engine: Engine
  @EnvironmentObject private var nav: Navigator
  @Environment(\.theme) private var theme
  @State private var text = ""
  @State private var asTask = false
  @State private var sent = false
  @FocusState private var focused: Bool

  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: sent ? "checkmark.circle.fill" : theme.icon(.jot))
        .font(.title3)
        .foregroundStyle(.tint)
        .contentTransition(.symbolEffect(.replace))
      TextField(sent ? "Added to today’s note" : asTask ? "New task for today" : "Jot something down", text: $text)
        .focused($focused)
        .submitLabel(.done)
        .onSubmit(save)
      Button {
        asTask.toggle()
      } label: {
        Image(systemName: asTask ? "checkmark.square.fill" : "checkmark.square")
          .font(.title3)
          .foregroundStyle(asTask ? AnyShapeStyle(.tint) : AnyShapeStyle(.secondary))
          .contentTransition(.symbolEffect(.replace))
      }
      .buttonStyle(.plain)
      .accessibilityLabel("As a to-do")
      .accessibilityAddTraits(asTask ? .isSelected : [])
    }
    .padding(.vertical, 4)
    .sensoryFeedback(.success, trigger: sent) { _, now in now }
    .onChange(of: nav.focusJot) { _, _ in focused = true }
    .onAppear { if nav.focusJot > 0 { focused = true } }
  }

  private func save() {
    let line = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !line.isEmpty else { return }
    text = ""
    Task {
      await engine.run("jot", ["text": line, "task": asTask])
      withAnimation { sent = true }
      try? await Task.sleep(for: .seconds(1.4))
      withAnimation { sent = false }
    }
  }
}

struct DailyCard: View {
  @Environment(\.theme) private var theme
  let daily: TodayData.Daily

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack {
        Label {
          SkinTitle(daily.exists ? "Today’s Note" : "Start Today’s Note")
        } icon: {
          Image(systemName: theme.icon(.daily))
        }
          .font(.headline.weight(theme.titleWeight == .bold ? .semibold : theme.titleWeight))
          .labelStyle(TintedIconLabel())
        Spacer()
        Image(systemName: "chevron.right")
          .font(.footnote.weight(.semibold))
          .foregroundStyle(.tertiary)
      }
      Group {
        if daily.exists {
          Text(daily.text.isEmpty ? "Empty so far. Tap to start writing." : daily.text)
        } else {
          Text(daily.hasTemplate ? "A fresh page for today, from your daily template." : "A fresh page for today.")
        }
      }
      .font(.subheadline)
      .foregroundStyle(daily.exists && !daily.text.isEmpty ? .primary : .secondary)
      .lineLimit(4)
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .padding(.vertical, 6)
    .contentShape(Rectangle())
  }
}

struct TintedIconLabel: LabelStyle {
  func makeBody(configuration: Configuration) -> some View {
    HStack(spacing: 8) {
      configuration.icon.foregroundStyle(.tint)
      configuration.title
    }
  }
}

struct RecentCard: View {
  @Environment(\.theme) private var theme
  let page: TodayData.Recent

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(page.title)
        .font(.subheadline.weight(.semibold))
        .lineLimit(2)
      Text(page.excerpt.isEmpty ? "Empty page" : page.excerpt)
        .font(.footnote)
        .foregroundStyle(.secondary)
        .lineLimit(3)
      Spacer(minLength: 0)
      Text(ago(page.mtime))
        .font(.caption)
        .foregroundStyle(.tertiary)
    }
    .padding(14)
    .frame(width: 168, height: 132, alignment: .topLeading)
    .themedCard(theme)
    .padding(.trailing, theme.inked ? 4 : 0)
    .padding(.bottom, theme.inked ? 4 : 0)
  }
}

/// "+" in a toolbar: a new page here, from a template, or a new folder.
struct NewPageMenu: View {
  @EnvironmentObject private var engine: Engine
  @EnvironmentObject private var nav: Navigator
  let folder: String
  let templates: [TemplateItem]
  var allowFolder = false
  @State private var picking = false
  @State private var makingDatabase = false
  @State private var namingFolder = false
  @State private var folderName = ""

  var body: some View {
    Menu {
      Button("New Page", systemImage: "doc.badge.plus") { create() }
      Button("From Template…", systemImage: "doc.on.doc") { picking = true }
      Button("New Database…", systemImage: "tablecells") { makingDatabase = true }
      if allowFolder {
        Button("New Folder", systemImage: "folder.badge.plus") {
          folderName = ""
          namingFolder = true
        }
      }
    } label: {
      Image(systemName: "plus")
    } primaryAction: {
      create()
    }
    .accessibilityLabel("New page")
    .sheet(isPresented: $picking) { TemplatePickerSheet(folder: folder) }
    .sheet(isPresented: $makingDatabase) { NewDatabaseView(folder: folder) }
    .alert("New Folder", isPresented: $namingFolder) {
      TextField("Name", text: $folderName)
      Button("Cancel", role: .cancel) {}
      Button("Create") {
        Task { await engine.run("createFolder", ["parent": folder, "name": folderName]) }
      }
    }
  }

  private func create() {
    Task {
      do {
        let path = try await engine.call("createNote", ["folder": folder, "name": "Untitled"], as: String.self)
        nav.push(.page(path))
      } catch {
        engine.show(error)
      }
    }
  }
}
