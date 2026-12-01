import SwiftUI

/// Appearance (skins), editor defaults and the vault, as a native form.
struct SettingsView: View {
  @EnvironmentObject private var engine: Engine
  @EnvironmentObject private var library: VaultLibrary
  @EnvironmentObject private var nav: Navigator
  @Environment(\.dismiss) private var dismiss
  @Environment(\.theme) private var theme

  private static let callouts: [(String, String)] = [
    ("note", "Note"), ("info", "Info"), ("tip", "Tip"), ("success", "Success"), ("question", "Question"),
    ("warning", "Warning"), ("danger", "Danger"), ("failure", "Failure"), ("bug", "Bug"), ("example", "Example"),
    ("quote", "Quote"), ("abstract", "Summary"),
  ]

  var body: some View {
    NavigationStack {
      Form {
        Group {
          if let s = engine.settings {
            Section {
              ForEach(s.skins) { skin in
                Button {
                  Task { await apply("setSkin", ["id": skin.id]) }
                } label: {
                  SkinRow(skin: skin, selected: skin.id == s.skin)
                }
              }
            } header: {
              Text("Skin")
            } footer: {
              Text("Skins change the page’s type, colour and motion, here and on your Mac.")
            }

            Section {
              Picker("Appearance", selection: Binding(get: { s.scheme }, set: { v in Task { await apply("setScheme", ["scheme": v]) } })) {
                Text("Automatic").tag("system")
                Text("Light").tag("light")
                Text("Dark").tag("dark")
              }
              .pickerStyle(.segmented)
              .disabled(s.forced != nil)
            } footer: {
              if let forced = s.forced {
                Text("This skin is always \(forced).")
              }
            }

            Section("Editor") {
              Picker("New Callouts", selection: pref(\.calloutType, "calloutType")) {
                ForEach(Self.callouts, id: \.0) { Text($0.1).tag($0.0) }
              }
              Toggle("Callout Title Line", isOn: pref(\.calloutTitled, "calloutTitled"))
              Picker("Callouts Can Fold", selection: pref(\.calloutFold, "calloutFold")) {
                Text("No").tag("")
                Text("Open").tag("+")
                Text("Closed").tag("-")
              }
              Toggle("Toggles Start Closed", isOn: pref(\.toggleCollapsed, "toggleCollapsed"))
              Toggle("Spell Check", isOn: pref(\.spellcheck, "spellcheck"))
            }
          }

          Section {
            Button {
              dismiss()
              nav.push(.templates)
            } label: {
              Label("Manage Templates", systemImage: "doc.on.doc")
            }
            NavigationLink {
              TemplateSettingsView()
            } label: {
              Label("Template Settings", systemImage: "slider.horizontal.3")
            }
          } header: {
            Text(theme.title("Templates"))
          } footer: {
            Text("Ready-made templates for people, places, companies, meetings and more. Long-press the app icon to start a page from one.")
          }

          if let vault = library.current {
            Section("Vault") {
              LabeledContent("Name", value: vault.name)
              LabeledContent("Location", value: vault.isLocal ? "On My iPhone" : vault.url.deletingLastPathComponent().lastPathComponent)
              Button("Switch Vault") {
                dismiss()
                library.close()
              }
            }
          }

          Section {
            LabeledContent("Version", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")
          } footer: {
            Text("Pages are plain Markdown files in your vault, so Obsidian and Inkwell can edit the same notes.")
          }
        }
        .themedRow(theme)
      }
      .themedList(theme)
      .navigationTitle(theme.title("Settings"))
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("Done") { dismiss() }
        }
      }
      .task { await engine.refreshSettings() }
    }
  }

  private func apply(_ method: String, _ args: [String: Any]) async {
    do {
      engine.settings = try await engine.call(method, args, as: EngineSettings.self)
    } catch {
      engine.show(error)
    }
  }

  /// A binding to an editor default that saves through the engine.
  private func pref<V>(_ key: WritableKeyPath<EngineSettings.Prefs, V>, _ name: String) -> Binding<V> {
    Binding(
      get: { engine.settings!.prefs[keyPath: key] },
      set: { value in Task { await apply("setPref", ["key": name, "value": value]) } }
    )
  }
}

struct SkinRow: View {
  let skin: EngineSettings.Skin
  let selected: Bool

  var body: some View {
    HStack(spacing: 14) {
      ZStack(alignment: .bottomTrailing) {
        RoundedRectangle(cornerRadius: 9, style: .continuous)
          .fill(Color(css: skin.swatch.first ?? "#ffffff") ?? .white)
        RoundedRectangle(cornerRadius: 5, style: .continuous)
          .fill(Color(css: skin.swatch.dropFirst().first ?? "#eeeeee") ?? .gray)
          .frame(width: 20, height: 14)
          .padding(5)
        Circle()
          .fill(Color(css: skin.swatch.last ?? "#000000") ?? .accentColor)
          .frame(width: 10, height: 10)
          .padding(7)
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      }
      .frame(width: 44, height: 36)
      .overlay(RoundedRectangle(cornerRadius: 9, style: .continuous).strokeBorder(.separator))
      VStack(alignment: .leading, spacing: 2) {
        Text(skin.name).foregroundStyle(.primary)
        Text(skin.description)
          .font(.footnote)
          .foregroundStyle(.secondary)
          .lineLimit(2)
      }
      Spacer()
      if selected {
        Image(systemName: "checkmark")
          .font(.body.weight(.semibold))
          .foregroundStyle(.tint)
      }
    }
    .contentShape(Rectangle())
  }
}
