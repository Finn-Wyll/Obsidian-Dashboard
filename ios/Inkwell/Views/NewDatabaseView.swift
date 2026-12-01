import SwiftUI

/// "New Database", the native way: where the pages come from (a folder you
/// already have, a tag, or a property such as type: person), a live preview
/// of what that picks up, which properties become columns, and the layout.
/// It writes an ordinary Obsidian .base file.
struct NewDatabaseView: View {
  @EnvironmentObject private var engine: Engine
  @EnvironmentObject private var nav: Navigator
  @Environment(\.theme) private var theme
  @Environment(\.dismiss) private var dismiss
  var folder: String = ""

  enum Kind: String, CaseIterable, Identifiable {
    case folder = "Folder", tag = "Tag", property = "Property", all = "All Pages"
    var id: String { rawValue }
    var symbol: String {
      switch self {
      case .folder: return "folder"
      case .tag: return "number"
      case .property: return "slider.horizontal.3"
      case .all: return "square.stack.3d.up"
      }
    }
  }

  @State private var options: DatabaseOptions?
  @State private var preview: DatabasePreview?
  @State private var kind: Kind = .folder
  @State private var chosenFolder = ""
  @State private var subfolders = true
  @State private var tag = ""
  @State private var key = ""
  @State private var value = ""
  @State private var name = ""
  @State private var layout = "table"
  @State private var columns: Set<String>?
  @State private var busy = false

  var body: some View {
    NavigationStack {
      Form {
        Section {
          TextField(suggestedName, text: $name)
            .font(.title3.weight(.semibold))
        } header: {
          Text(theme.title("Name"))
        }

        Section {
          Picker("Show pages from", selection: $kind) {
            ForEach(Kind.allCases) { k in Label(k.rawValue, systemImage: k.symbol).tag(k) }
          }
          .pickerStyle(.menu)
          switch kind {
          case .folder:
            Picker("Folder", selection: $chosenFolder) {
              ForEach(options?.folders ?? [], id: \.self) { Text($0).tag($0) }
            }
            Toggle("Include Subfolders", isOn: $subfolders)
          case .tag:
            Picker("Tag", selection: $tag) {
              ForEach(options?.tags ?? [], id: \.tag) { t in Text("#\(t.tag)  (\(t.count))").tag(t.tag) }
            }
          case .property:
            Picker("Property", selection: $key) {
              ForEach(options?.properties ?? [], id: \.key) { p in Text("\(p.key)  (\(p.count))").tag(p.key) }
            }
            Picker("Is", selection: $value) {
              Text("Anything").tag("")
              ForEach(options?.properties.first { $0.key == key }?.values ?? [], id: \.value) { v in Text("\(v.value)  (\(v.count))").tag(v.value) }
            }
          case .all:
            EmptyView()
          }
        } header: {
          Text(theme.title("Pages"))
        } footer: {
          if let preview {
            VStack(alignment: .leading, spacing: 6) {
              Text("\(preview.count) page\(preview.count == 1 ? "" : "s") · \(preview.description)")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(theme.accent)
              if !preview.names.isEmpty {
                Text(preview.names.joined(separator: ", ") + (preview.count > preview.names.count ? " and \(preview.count - preview.names.count) more" : ""))
                  .lineLimit(2)
              }
            }
            .padding(.top, 4)
            .contentTransition(.numericText())
            .animation(.smooth(duration: 0.2), value: preview.count)
          }
        }

        if let preview, !preview.columns.isEmpty {
          Section {
            ForEach(preview.columns) { c in
              Button {
                var next = chosen
                if next.contains(c.id) { next.remove(c.id) } else { next.insert(c.id) }
                columns = next
              } label: {
                HStack {
                  Image(systemName: chosen.contains(c.id) ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(chosen.contains(c.id) ? AnyShapeStyle(theme.accent) : AnyShapeStyle(.tertiary))
                    .font(.title3)
                    .contentTransition(.symbolEffect(.replace))
                  Text(c.label).foregroundStyle(.primary)
                  Spacer()
                  Text(c.type == "file" ? "From the file" : "\(c.count) of \(preview.count)")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                }
              }
              .sensoryFeedback(.selection, trigger: chosen.contains(c.id))
            }
          } header: {
            Text(theme.title("Columns"))
          } footer: {
            Text("From the properties these pages use. You can change them any time.")
          }
        }

        Section {
          Picker("Look", selection: $layout) {
            Label("Table", systemImage: "tablecells").tag("table")
            Label("Cards", systemImage: "square.grid.2x2").tag("cards")
            Label("List", systemImage: "list.bullet").tag("list")
          }
          .pickerStyle(.segmented)
        } header: {
          Text(theme.title("Look"))
        } footer: {
          Text("Saved as an Obsidian database (.base), so it works in Obsidian too.")
        }
      }
      .themedList(theme)
      .navigationTitle(theme.title("New Database"))
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Cancel") { dismiss() }
        }
        ToolbarItem(placement: .confirmationAction) {
          Button("Create") { Task { await create() } }
            .fontWeight(.semibold)
            .disabled(busy || (kind == .tag && tag.isEmpty) || (kind == .property && key.isEmpty) || (kind == .folder && chosenFolder.isEmpty))
        }
      }
      .task { await loadOptions() }
      .task(id: sourceKey) { await loadPreview() }
    }
  }

  private var chosen: Set<String> {
    columns ?? Set((preview?.columns ?? []).filter { $0.type != "file" }.prefix(4).map(\.id))
  }

  private var sourceKey: String { "\(kind.rawValue)|\(chosenFolder)|\(subfolders)|\(tag)|\(key)|\(value)" }

  private var source: [String: Any] {
    switch kind {
    case .folder: return ["kind": "folder", "folder": chosenFolder, "subfolders": subfolders]
    case .tag: return ["kind": "tag", "tag": tag]
    case .property: return ["kind": "property", "key": key, "value": value]
    case .all: return ["kind": "all"]
    }
  }

  private var suggestedName: String {
    switch kind {
    case .folder: return chosenFolder.split(separator: "/").last.map(String.init) ?? "Database"
    case .tag: return tag.isEmpty ? "Database" : tag.prefix(1).uppercased() + tag.dropFirst()
    case .property:
      guard !value.isEmpty else { return key.isEmpty ? "Database" : key.prefix(1).uppercased() + key.dropFirst() }
      let v = value.prefix(1).uppercased() + value.dropFirst()
      return v.hasSuffix("s") ? v : v + "s"
    case .all: return "All pages"
    }
  }

  private func loadOptions() async {
    guard let o = try? await engine.call("databaseOptions", as: DatabaseOptions.self) else { return }
    options = o
    chosenFolder = folder.isEmpty ? (o.folders.first ?? "") : folder
    tag = o.tags.first?.tag ?? ""
    key = o.properties.first?.key ?? ""
    value = o.properties.first?.values.first?.value ?? ""
    if o.folders.isEmpty { kind = .all }
    await loadPreview()
  }

  private func loadPreview() async {
    guard options != nil else { return }
    columns = nil
    preview = try? await engine.call("databasePreview", ["source": source], as: DatabasePreview.self)
  }

  private func create() async {
    busy = true
    defer { busy = false }
    let cols = (preview?.columns ?? []).map(\.id).filter { chosen.contains($0) }
    do {
      let path = try await engine.call(
        "createDatabase",
        ["name": name.isEmpty ? suggestedName : name, "source": source, "columns": cols, "layout": layout],
        as: String.self)
      UINotificationFeedbackGenerator().notificationOccurred(.success)
      dismiss()
      try? await Task.sleep(for: .milliseconds(250))
      nav.push(.page(path))
    } catch {
      engine.show(error)
    }
  }
}
