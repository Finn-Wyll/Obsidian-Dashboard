import SwiftUI

/// A page: the Inkwell editor (shared web view) under a native navigation bar,
/// with page actions in a native menu.
struct PageView: View {
  @EnvironmentObject private var engine: Engine
  @EnvironmentObject private var nav: Navigator
  @Environment(\.dismiss) private var dismiss
  @State private var path: String
  @State private var info: PageInfo?
  @State private var showInfo = false
  @State private var showHistory = false
  @State private var moving = false
  @State private var renaming = false
  @State private var newName = ""
  @State private var deleting = false

  init(path: String) {
    _path = State(initialValue: path)
  }

  var body: some View {
    WebSlot(key: path) {
      let path = path
      Task { await engine.run("showPage", ["path": path]) }
    }
    .ignoresSafeArea(.container, edges: .bottom)
    .ignoresSafeArea(.keyboard)
    .background((engine.settings?.backgroundColor ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    .navigationTitle(nameOf(path))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar(.hidden, for: .tabBar)
    .toolbar {
      ToolbarItem(placement: .topBarTrailing) {
        Button {
          Task { await engine.run("find") }
        } label: {
          Image(systemName: "magnifyingglass")
        }
        .accessibilityLabel("Find in page")
      }
      ToolbarItem(placement: .topBarTrailing) {
        Menu {
          Section {
            Button(info?.bookmarked == true ? "Remove Bookmark" : "Bookmark", systemImage: info?.bookmarked == true ? "bookmark.slash" : "bookmark") {
              Task {
                await engine.run("toggleBookmark", ["path": path])
                await loadInfo()
              }
            }
            Button("Page Info", systemImage: "info.circle") { showInfo = true }
            Button("Version History", systemImage: "clock.arrow.circlepath") { showHistory = true }
          }
          if let outline = info?.outline, !outline.isEmpty {
            Menu("Jump to Heading", systemImage: "list.bullet.indent") {
              ForEach(outline) { h in
                Button(String(repeating: "   ", count: max(0, h.level - 1)) + h.text) {
                  Task { await engine.run("scrollToHeading", ["level": h.level, "text": h.text, "nth": h.nth]) }
                }
              }
            }
          }
          Section {
            Button("Rename", systemImage: "pencil") {
              newName = nameOf(path)
              renaming = true
            }
            Button("Move to…", systemImage: "folder") { moving = true }
            Menu("Export", systemImage: "square.and.arrow.up") {
              Button("Markdown") { export("md") }
              Button("Word Document") { export("docx") }
              Button("Plain Text") { export("txt") }
            }
          }
          Section {
            Button("Delete", systemImage: "trash", role: .destructive) { deleting = true }
          }
        } label: {
          Image(systemName: "ellipsis")
        }
        .accessibilityLabel("Page actions")
      }
    }
    .task(id: "\(path)|\(engine.revision)") { await loadInfo() }
    .onReceive(NotificationCenter.default.publisher(for: .pageMoved)) { note in
      if note.userInfo?["from"] as? String == path, let to = note.userInfo?["to"] as? String { path = to }
    }
    .sheet(isPresented: $showInfo) {
      PageInfoSheet(path: path) { route in
        showInfo = false
        nav.push(route)
      }
    }
    .sheet(isPresented: $showHistory) { HistoryView(path: path) }
    .sheet(isPresented: $moving) { MovePicker(path: path) }
    .alert("Rename Page", isPresented: $renaming) {
      TextField("Name", text: $newName)
      Button("Cancel", role: .cancel) {}
      Button("Rename") { Task { await engine.run("rename", ["path": path, "name": newName]) } }
    }
    .confirmationDialog("Delete “\(nameOf(path))”?", isPresented: $deleting, titleVisibility: .visible) {
      Button("Move to Trash", role: .destructive) {
        Task {
          await engine.run("trash", ["path": path])
          dismiss()
        }
      }
    } message: {
      Text("It goes to the vault’s .trash folder, like in Obsidian.")
    }
  }

  private func loadInfo() async {
    if let i = try? await engine.call("pageInfo", ["path": path], as: PageInfo.self) { info = i }
  }

  private func export(_ format: String) {
    Task { await engine.run("exportPage", ["path": path, "format": format]) }
  }
}

/// Outline, links in and out, tags and counts for a page.
struct PageInfoSheet: View {
  @EnvironmentObject private var engine: Engine
  @Environment(\.theme) private var theme
  @Environment(\.dismiss) private var dismiss
  let path: String
  let open: (Route) -> Void
  @State private var info: PageInfo?

  var body: some View {
    NavigationStack {
      List {
        Group {
          if let info {
            Section {
              LabeledContent("Words", value: info.words.formatted())
              LabeledContent("Edited", value: Date(timeIntervalSince1970: info.mtime / 1000).formatted(date: .abbreviated, time: .shortened))
              if !info.folder.isEmpty { LabeledContent("Folder", value: info.folder) }
            }
            if !info.outline.isEmpty {
              Section("Outline") {
                ForEach(info.outline) { h in
                  Button {
                    Task { await engine.run("scrollToHeading", ["level": h.level, "text": h.text, "nth": h.nth]) }
                    dismiss()
                  } label: {
                    Text(h.text)
                      .font(h.level <= 1 ? .body.weight(.semibold) : .body)
                      .foregroundStyle(.primary)
                      .padding(.leading, CGFloat(max(0, h.level - 1)) * 14)
                  }
                }
              }
            }
            Section("Linked From") {
              if info.backlinks.isEmpty {
                Text("No pages link here yet.").foregroundStyle(.secondary)
              }
              ForEach(info.backlinks) { ref in
                Button {
                  open(.page(ref.path))
                } label: {
                  Label(ref.title, systemImage: "arrow.turn.down.left").foregroundStyle(.primary)
                }
              }
            }
            if !info.links.isEmpty {
              Section("Links To") {
                ForEach(info.links) { link in
                  if let target = link.path {
                    Button {
                      open(.page(target))
                    } label: {
                      Label(link.title, systemImage: "arrow.up.right").foregroundStyle(.primary)
                    }
                  } else {
                    Label(link.title, systemImage: "questionmark.circle").foregroundStyle(.secondary)
                  }
                }
              }
            }
            if !info.tags.isEmpty {
              Section("Tags") {
                Text(info.tags.map { "#" + $0 }.joined(separator: "  ")).foregroundStyle(.tint)
              }
            }
          }
        }
        .themedRow(theme)
      }
      .themedList(theme)
      .navigationTitle(info?.title ?? nameOf(path))
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("Done") { dismiss() }
        }
      }
      .task { info = try? await engine.call("pageInfo", ["path": path], as: PageInfo.self) }
    }
    .presentationDetents([.medium, .large])
  }
}

/// Earlier versions of a page (kept on this device), with restore.
struct HistoryView: View {
  @EnvironmentObject private var engine: Engine
  @Environment(\.theme) private var theme
  @Environment(\.dismiss) private var dismiss
  let path: String
  @State private var versions: [Version]?

  var body: some View {
    NavigationStack {
      List {
        Group {
          if let versions {
            if versions.isEmpty {
              ContentUnavailableView("No Earlier Versions", systemImage: "clock", description: Text("Versions are saved here as you edit this page."))
            }
            ForEach(versions) { v in
              NavigationLink {
                VersionPreview(path: path, version: v) { dismiss() }
              } label: {
                VStack(alignment: .leading, spacing: 2) {
                  Text(Date(timeIntervalSince1970: v.time / 1000).formatted(date: .abbreviated, time: .shortened))
                  Text("\(v.words) words").font(.footnote).foregroundStyle(.secondary)
                }
              }
            }
          }
        }
        .themedRow(theme)
      }
      .themedList(theme)
      .navigationTitle(theme.title("Version History"))
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Close") { dismiss() }
        }
      }
      .task { versions = try? await engine.call("history", ["path": path], as: [Version].self) }
    }
  }
}

struct VersionPreview: View {
  @EnvironmentObject private var engine: Engine
  let path: String
  let version: Version
  let done: () -> Void

  var body: some View {
    ScrollView {
      Text(version.content)
        .font(.system(.callout, design: .monospaced))
        .textSelection(.enabled)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
    }
    .navigationTitle(Date(timeIntervalSince1970: version.time / 1000).formatted(date: .abbreviated, time: .shortened))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      ToolbarItem(placement: .confirmationAction) {
        Button("Restore") {
          Task {
            await engine.run("restore", ["path": path, "id": version.id])
            done()
          }
        }
      }
    }
  }
}

/// The whole vault as a graph (the same graph as the Mac app).
struct GraphScreen: View {
  @EnvironmentObject private var engine: Engine

  var body: some View {
    WebSlot(key: "graph") {
      Task { await engine.run("showGraph") }
    }
    .ignoresSafeArea(.container, edges: .bottom)
    .background((engine.settings?.backgroundColor ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    .navigationTitle("Graph")
    .navigationBarTitleDisplayMode(.inline)
    .toolbar(.hidden, for: .tabBar)
  }
}
