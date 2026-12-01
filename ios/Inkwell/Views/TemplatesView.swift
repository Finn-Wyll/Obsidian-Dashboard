import SwiftUI

/// Templates: your own, a gallery of ready-made ones, and their settings.
/// Templates stay out of Pages and Search; this is where they're managed.
struct TemplatesScreen: View {
  @EnvironmentObject private var engine: Engine
  @EnvironmentObject private var nav: Navigator
  @Environment(\.theme) private var theme
  @State private var info: TemplatesInfo?
  @State private var naming = false
  @State private var newName = ""
  @State private var deleting: TemplatesInfo.Item?

  var body: some View {
    List {
      if let info {
        Section {
          if info.templates.isEmpty {
            Text("No templates yet. Add a ready-made one below, or tap + for a blank one.")
              .font(.subheadline)
              .foregroundStyle(.secondary)
              .padding(.vertical, 4)
          }
          ForEach(info.templates) { t in
            NavigationLink(value: Route.page(t.path)) {
              TemplateRow(item: t)
            }
            .swipeActions(edge: .trailing) {
              Button("Delete", systemImage: "trash", role: .destructive) { deleting = t }
            }
            .swipeActions(edge: .leading) {
              Button(t.isDaily ? "Not Daily" : "Daily", systemImage: t.isDaily ? "star.slash" : "star") {
                Task { await setDaily(t) }
              }
              .tint(.orange)
            }
            .contextMenu {
              Button("New Page from Template", systemImage: "doc.badge.plus") { Task { await use(t) } }
              Button(t.isDaily ? "Stop Using for Daily Notes" : "Use for Daily Notes", systemImage: "sun.horizon") {
                Task { await setDaily(t) }
              }
              Divider()
              Button("Delete", systemImage: "trash", role: .destructive) { deleting = t }
            }
          }
        } header: {
          Text(theme.title("Your Templates"))
        } footer: {
          Text("Type / in a page and pick one to drop it in. Placeholders like the date are filled in when it’s used.")
        }
        .themedRow(theme)

        if !info.starters.isEmpty {
          Section {
            ForEach(info.starters) { s in
              Button {
                Task { await install(s) }
              } label: {
                HStack(spacing: 14) {
                  StarterTile(symbol: s.symbol)
                  VStack(alignment: .leading, spacing: 2) {
                    Text(s.name).font(.body.weight(.medium)).foregroundStyle(.primary)
                    Text(s.description).font(.footnote).foregroundStyle(.secondary).lineLimit(2)
                  }
                  Spacer(minLength: 8)
                  Image(systemName: "plus.circle.fill")
                    .font(.title3)
                    .foregroundStyle(.tint)
                }
                .padding(.vertical, 2)
              }
            }
          } header: {
            Text(theme.title("Ready-Made"))
          } footer: {
            Text("One tap adds it to your templates, ready to change.")
          }
          .themedRow(theme)
        }

        Section {
          NavigationLink {
            TemplateSettingsView()
          } label: {
            Label("Template Settings", systemImage: "slider.horizontal.3")
          }
        } footer: {
          Text("Templates live in “\(info.settings.folder)” in your vault, shared with Obsidian.")
        }
        .themedRow(theme)
      }
    }
    .listStyle(.insetGrouped)
    .themedList(theme)
    .navigationTitle(theme.title("Templates"))
    .toolbar {
      ToolbarItem(placement: .topBarTrailing) {
        Button {
          newName = ""
          naming = true
        } label: {
          Image(systemName: "plus")
        }
        .accessibilityLabel("New template")
      }
    }
    .overlay { if info == nil { ProgressView() } }
    .task(id: engine.revision) { await load() }
    .alert("New Template", isPresented: $naming) {
      TextField("Name", text: $newName)
      Button("Cancel", role: .cancel) {}
      Button("Create") {
        Task {
          if let path = try? await engine.call("createTemplate", ["name": newName], as: String.self) { nav.push(.page(path)) }
        }
      }
    } message: {
      Text("A blank template you can fill in. Use the Insert buttons above it for the page name or today’s date.")
    }
    .confirmationDialog(
      deleting.map { "Delete the “\($0.name)” template?" } ?? "",
      isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
      titleVisibility: .visible
    ) {
      Button("Move to Trash", role: .destructive) {
        if let t = deleting { Task { await engine.run("trash", ["path": t.path]) } }
      }
    } message: {
      Text("Pages already made from it are not changed.")
    }
  }

  private func load() async {
    if let i = try? await engine.call("templatesInfo", as: TemplatesInfo.self) {
      withAnimation(.smooth(duration: 0.25)) { info = i }
    }
    PreviewSignal.ready()
  }

  private func install(_ s: TemplatesInfo.Starter) async {
    UIImpactFeedbackGenerator(style: .light).impactOccurred()
    await engine.run("installStarter", ["id": s.id])
    await load()
  }

  private func setDaily(_ t: TemplatesInfo.Item) async {
    let value = t.isDaily ? "" : String(t.path.dropLast(t.path.lowercased().hasSuffix(".md") ? 3 : 0))
    _ = try? await engine.call("saveTemplateSettings", ["change": ["dailyTemplate": value]], as: JSONValue.self)
    await load()
  }

  private func use(_ t: TemplatesInfo.Item) async {
    if let path = try? await engine.call("newFromTemplate", ["template": t.path, "folder": ""], as: String.self) {
      nav.push(.page(path))
    }
  }
}

struct TemplateRow: View {
  @Environment(\.theme) private var theme
  let item: TemplatesInfo.Item

  var body: some View {
    HStack(spacing: 14) {
      StarterTile(symbol: item.symbol ?? "doc.text")
      VStack(alignment: .leading, spacing: 3) {
        HStack(spacing: 6) {
          Text(item.name).font(.body.weight(.medium))
          if item.isDaily {
            Label("Daily", systemImage: "sun.horizon.fill")
              .labelStyle(.titleAndIcon)
              .font(.caption2.weight(.semibold))
              .padding(.horizontal, 7)
              .padding(.vertical, 2)
              .background(theme.accent.opacity(0.14), in: Capsule())
              .foregroundStyle(theme.accent)
          }
        }
        Text(item.summary)
          .font(.footnote)
          .foregroundStyle(.secondary)
          .lineLimit(2)
      }
    }
    .padding(.vertical, 2)
  }
}

/// The rounded icon tile used for templates.
struct StarterTile: View {
  @Environment(\.theme) private var theme
  let symbol: String

  var body: some View {
    Image(systemName: symbol)
      .font(.system(size: 17, weight: .medium))
      .foregroundStyle(theme.accent)
      .frame(width: 36, height: 36)
      .background(theme.accent.opacity(0.13), in: RoundedRectangle(cornerRadius: theme.skin == "redline" ? 2 : 10, style: .continuous))
  }
}

/// Where templates and daily notes live, and how dates are written, with
/// a live preview of each format.
struct TemplateSettingsView: View {
  @EnvironmentObject private var engine: Engine
  @Environment(\.theme) private var theme
  @State private var settings: TemplatesInfo.Settings?
  @State private var templates: [TemplatesInfo.Item] = []
  @State private var folders: [String] = []
  @State private var previews: [String: String] = [:]

  var body: some View {
    Form {
      if let s = settings {
        Group {
          Section {
            Picker("Folder", selection: binding(\.folder, "folder")) {
              ForEach(Array(Set(folders + [s.folder])).sorted(), id: \.self) { f in Text(f.isEmpty ? "Vault Root" : f).tag(f) }
            }
          } header: {
            Text(theme.title("Templates"))
          } footer: {
            Text("The folder Inkwell and Obsidian read templates from. It’s hidden from Pages and Search.")
          }

          Section {
            formatRow("Date", key: \.dateFormat, name: "dateFormat", placeholder: "YYYY-MM-DD")
            formatRow("Time", key: \.timeFormat, name: "timeFormat", placeholder: "HH:mm")
          } header: {
            Text(theme.title("Placeholders"))
          } footer: {
            Text("How {{date}} and {{time}} are written. YYYY year, MM month, DD day, dddd weekday, HH:mm time.")
          }

          Section {
            Picker("Template", selection: binding(\.dailyTemplate, "dailyTemplate")) {
              Text("None").tag("")
              ForEach(templates) { t in Text(t.name).tag(String(t.path.dropLast(t.path.lowercased().hasSuffix(".md") ? 3 : 0))) }
            }
            Picker("Folder", selection: binding(\.dailyFolder, "dailyFolder")) {
              ForEach(Array(Set([""] + folders + [s.dailyFolder])).sorted(), id: \.self) { f in Text(f.isEmpty ? "Vault Root" : f).tag(f) }
            }
            formatRow("Name", key: \.dailyFormat, name: "dailyFormat", placeholder: "YYYY-MM-DD")
          } header: {
            Text(theme.title("Daily Notes"))
          } footer: {
            Text("Today’s note is made in this folder, named this way, from this template.")
          }
        }
        .themedRow(theme)
      }
    }
    .themedList(theme)
    .navigationTitle(theme.title("Template Settings"))
    .navigationBarTitleDisplayMode(.inline)
    .task { await load() }
  }

  private func formatRow(_ label: String, key: WritableKeyPath<TemplatesInfo.Settings, String>, name: String, placeholder: String) -> some View {
    HStack {
      Text(label)
      TextField(placeholder, text: binding(key, name, live: false))
        .multilineTextAlignment(.trailing)
        .font(.body.monospaced())
        .autocorrectionDisabled()
        .textInputAutocapitalization(.never)
        .onSubmit { Task { await save([name: settings?[keyPath: key] ?? ""]) } }
      Text(previews[name] ?? "")
        .font(.footnote.monospaced())
        .foregroundStyle(.secondary)
        .frame(minWidth: 86, alignment: .trailing)
    }
    .task(id: settings?[keyPath: key]) {
      let format = settings?[keyPath: key] ?? ""
      previews[name] = (try? await engine.call("previewFormat", ["format": format.isEmpty ? placeholder : format], as: String.self)) ?? ""
    }
  }

  /// A binding that saves on change (pickers) or only on submit (text).
  private func binding(_ key: WritableKeyPath<TemplatesInfo.Settings, String>, _ name: String, live: Bool = true) -> Binding<String> {
    Binding(
      get: { settings?[keyPath: key] ?? "" },
      set: { value in
        settings?[keyPath: key] = value
        if live { Task { await save([name: value]) } }
      })
  }

  private func save(_ change: [String: String]) async {
    if let s = try? await engine.call("saveTemplateSettings", ["change": change], as: TemplatesInfo.Settings.self) { settings = s }
  }

  private func load() async {
    if let i = try? await engine.call("templatesInfo", as: TemplatesInfo.self) {
      settings = i.settings
      templates = i.templates
    }
    folders = ((try? await engine.call("folders", as: [String].self)) ?? []).filter { !$0.isEmpty }
  }
}

/// "From Template": a quick sheet of your templates and the ready-made ones.
/// Tapping one makes the page straight away.
struct TemplatePickerSheet: View {
  @EnvironmentObject private var engine: Engine
  @EnvironmentObject private var nav: Navigator
  @Environment(\.theme) private var theme
  @Environment(\.dismiss) private var dismiss
  let folder: String
  @State private var info: TemplatesInfo?

  private let columns = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]

  var body: some View {
    NavigationStack {
      ScrollView {
        if let info {
          VStack(alignment: .leading, spacing: 22) {
            if !info.templates.isEmpty {
              grid(title: "Your Templates", items: info.templates.map { ($0.path, $0.name, $0.symbol ?? "doc.text", $0.summary, false) })
            }
            if !info.starters.isEmpty {
              grid(title: "Ready-Made", items: info.starters.map { ("starter:" + $0.id, $0.name, $0.symbol, $0.description, true) })
            }
          }
          .padding(.horizontal, 16)
          .padding(.bottom, 24)
        }
      }
      .background { SkinBackdrop(theme: theme) }
      .navigationTitle(theme.title("New from Template"))
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Cancel") { dismiss() }
        }
        ToolbarItem(placement: .primaryAction) {
          Button {
            dismiss()
            nav.push(.templates)
          } label: {
            Text("Manage")
          }
        }
      }
      .task { info = try? await engine.call("templatesInfo", as: TemplatesInfo.self) }
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
  }

  private func grid(title: String, items: [(String, String, String, String, Bool)]) -> some View {
    VStack(alignment: .leading, spacing: 10) {
      Text(theme.title(title))
        .font(.footnote.weight(.semibold))
        .foregroundStyle(.secondary)
        .textCase(theme.skin == "redline" ? .uppercase : nil)
        .padding(.leading, 4)
      LazyVGrid(columns: columns, spacing: 12) {
        ForEach(items, id: \.0) { id, name, symbol, detail, isStarter in
          Button {
            Task { await make(id: id, isStarter: isStarter) }
          } label: {
            VStack(alignment: .leading, spacing: 8) {
              StarterTile(symbol: symbol)
              Text(name).font(.subheadline.weight(.semibold)).foregroundStyle(theme.text).lineLimit(1)
              Text(detail).font(.caption).foregroundStyle(theme.text2).lineLimit(2, reservesSpace: true)
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .themedCard(theme)
          }
          .buttonStyle(PressCard())
          .accessibilityHint(isStarter ? "Adds this template, then makes a page from it" : "Makes a page from this template")
        }
      }
    }
  }

  private func make(id: String, isStarter: Bool) async {
    UIImpactFeedbackGenerator(style: .light).impactOccurred()
    var template = id
    if isStarter {
      guard let path = try? await engine.call("installStarter", ["id": String(id.dropFirst("starter:".count))], as: String.self) else { return }
      template = path
    }
    if let path = try? await engine.call("newFromTemplate", ["template": template, "folder": folder], as: String.self) {
      dismiss()
      try? await Task.sleep(for: .milliseconds(250))
      nav.push(.page(path))
    }
  }
}

/// A card that presses in under the finger.
struct PressCard: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .scaleEffect(configuration.isPressed ? 0.96 : 1)
      .animation(.spring(response: 0.25, dampingFraction: 0.7), value: configuration.isPressed)
  }
}
