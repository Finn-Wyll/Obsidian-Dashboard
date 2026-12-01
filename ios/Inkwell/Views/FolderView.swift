import SwiftUI
import UniformTypeIdentifiers

/// A folder of the vault, newest pages first. Swipe to delete or move,
/// long-press for everything else.
struct FolderView: View {
  @EnvironmentObject private var engine: Engine
  @EnvironmentObject private var nav: Navigator
  @EnvironmentObject private var library: VaultLibrary
  @Environment(\.theme) private var theme
  let path: String
  @State private var listing: FolderListing?
  @State private var templates: [TemplateItem] = []
  @State private var moving: FolderEntry?
  @State private var renaming: FolderEntry?
  @State private var newName = ""
  @State private var deleting: FolderEntry?
  @State private var importing = false

  var body: some View {
    List {
      if let listing {
        ForEach(listing.entries) { entry in
          NavigationLink(value: entry.isFolder ? Route.folder(entry.path) : Route.page(entry.path)) {
            EntryRow(entry: entry)
          }
          .swipeActions(edge: .trailing) {
            Button("Delete", systemImage: "trash", role: .destructive) { deleting = entry }
            Button("Move", systemImage: "folder") { moving = entry }
              .tint(.indigo)
          }
          .swipeActions(edge: .leading) {
            Button(entry.bookmarked ? "Remove Bookmark" : "Bookmark", systemImage: entry.bookmarked ? "bookmark.slash" : "bookmark") {
              Task { await engine.run("toggleBookmark", ["path": entry.path]) }
            }
            .tint(.orange)
          }
          .contextMenu {
            Button("Rename", systemImage: "pencil") {
              newName = entry.name
              renaming = entry
            }
            Button("Move to…", systemImage: "folder") { moving = entry }
            Button(entry.bookmarked ? "Remove Bookmark" : "Bookmark", systemImage: entry.bookmarked ? "bookmark.slash" : "bookmark") {
              Task { await engine.run("toggleBookmark", ["path": entry.path]) }
            }
            Divider()
            Button("Delete", systemImage: "trash", role: .destructive) { deleting = entry }
          }
          .themedRow(theme)
        }
        if listing.entries.isEmpty {
          ContentUnavailableView {
            Label("Nothing Here Yet", systemImage: "doc.text")
          } description: {
            Text("Tap + to write the first page in this folder.")
          }
          .listRowBackground(Color.clear)
        }
      }
    }
    .listStyle(.insetGrouped)
    .themedList(theme)
    .navigationTitle(theme.title(path.isEmpty ? (library.current?.name ?? "Pages") : nameOf(path)))
    .toolbar {
      if path.isEmpty {
        ToolbarItem(placement: .topBarLeading) {
          NavigationLink(value: Route.graph) {
            Image(systemName: theme.icon(.graph))
          }
          .accessibilityLabel("Graph")
        }
      }
      ToolbarItem(placement: .topBarTrailing) {
        Menu {
          Button("Import File…", systemImage: "square.and.arrow.down") { importing = true }
          Button("Templates", systemImage: "doc.on.doc") { nav.push(.templates) }
        } label: {
          Image(systemName: "ellipsis")
        }
        .accessibilityLabel("More")
      }
      ToolbarItem(placement: .topBarTrailing) {
        NewPageMenu(folder: path, templates: templates, allowFolder: true)
      }
    }
    .overlay { if listing == nil { ProgressView() } }
    .refreshable { await engine.run("rescan") }
    .task(id: engine.revision) {
      listing = try? await engine.call("folder", ["path": path], as: FolderListing.self)
      if !PreviewSignal.waitsForPage { PreviewSignal.ready() }
      templates = (try? await engine.call("templates", as: [TemplateItem].self)) ?? []
    }
    .sheet(item: $moving) { entry in MovePicker(path: entry.path) }
    .alert("Rename", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
      TextField("Name", text: $newName)
      Button("Cancel", role: .cancel) {}
      Button("Rename") {
        if let entry = renaming { Task { await engine.run("rename", ["path": entry.path, "name": newName]) } }
      }
    }
    .confirmationDialog(
      deleting.map { "Delete “\($0.name)”?" } ?? "",
      isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
      titleVisibility: .visible
    ) {
      Button("Move to Trash", role: .destructive) {
        if let entry = deleting { Task { await engine.run("trash", ["path": entry.path]) } }
      }
    } message: {
      Text(deleting?.isFolder == true ? "The folder and everything in it go to the vault’s .trash folder." : "It goes to the vault’s .trash folder, like in Obsidian.")
    }
    .fileImporter(isPresented: $importing, allowedContentTypes: Self.importTypes, allowsMultipleSelection: true) { result in
      guard case .success(let urls) = result else { return }
      Task { await importFiles(urls) }
    }
  }

  static let importTypes: [UTType] = [
    .plainText, UTType(filenameExtension: "md") ?? .plainText, UTType(filenameExtension: "docx") ?? .data,
  ]

  private func importFiles(_ urls: [URL]) async {
    var last: String?
    for url in urls {
      let ok = url.startAccessingSecurityScopedResource()
      defer { if ok { url.stopAccessingSecurityScopedResource() } }
      guard let data = try? Data(contentsOf: url) else { continue }
      do {
        last = try await engine.call(
          "importFile", ["name": url.lastPathComponent, "base64": data.base64EncodedString(), "folder": path], as: String?.self)
      } catch {
        engine.show(error)
      }
    }
    if let last, urls.count == 1 { nav.push(.page(last)) }
  }
}

struct EntryRow: View {
  @Environment(\.theme) private var theme
  let entry: FolderEntry

  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: icon)
        .font(.title3)
        .foregroundStyle(entry.isFolder ? AnyShapeStyle(.tint) : AnyShapeStyle(.secondary))
        .frame(width: 28)
      VStack(alignment: .leading, spacing: 3) {
        HStack(spacing: 6) {
          Text(entry.name)
            .font(.body.weight(entry.isFolder ? .medium : .regular))
            .lineLimit(1)
          if entry.bookmarked {
            Image(systemName: "bookmark.fill")
              .font(.caption2)
              .foregroundStyle(theme.styled ? theme.accent : .orange)
          }
        }
        if entry.isFolder {
          Text(entry.count == 1 ? "1 item" : "\(entry.count) items")
            .font(.footnote)
            .foregroundStyle(.secondary)
        } else {
          Text(entry.excerpt.isEmpty ? ago(entry.mtime) : "\(ago(entry.mtime))  \(entry.excerpt)")
            .font(.footnote)
            .foregroundStyle(.secondary)
            .lineLimit(2)
        }
      }
    }
    .padding(.vertical, 2)
  }

  private var icon: String {
    switch entry.kind {
    case "folder": return theme.icon(.folder)
    case "base": return theme.icon(.base)
    default: return theme.icon(.page)
    }
  }
}

/// Pick a folder to move a page or folder into.
struct MovePicker: View {
  @EnvironmentObject private var engine: Engine
  @Environment(\.dismiss) private var dismiss
  let path: String
  @Environment(\.theme) private var theme
  @State private var folders: [String] = []

  var body: some View {
    NavigationStack {
      List(folders, id: \.self) { folder in
        let here = parentOf(path) == folder
        let inside = folder == path || folder.hasPrefix(path + "/")
        Button {
          Task {
            await engine.run("moveInto", ["path": path, "folder": folder])
            dismiss()
          }
        } label: {
          HStack(spacing: 12) {
            Image(systemName: folder.isEmpty ? "tray.full" : theme.icon(.folder))
              .foregroundStyle(.tint)
            Text(folder.isEmpty ? "Vault Root" : folder)
              .foregroundStyle(.primary)
            Spacer()
            if here {
              Text("Current").font(.footnote).foregroundStyle(.secondary)
            }
          }
          .padding(.leading, CGFloat(folder.split(separator: "/").count > 1 ? (folder.split(separator: "/").count - 1) * 14 : 0))
        }
        .disabled(here || inside)
        .themedRow(theme)
      }
      .themedList(theme)
      .navigationTitle("Move “\(nameOf(path))”")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Cancel") { dismiss() }
        }
      }
      .task { folders = (try? await engine.call("folders", as: [String].self)) ?? [] }
    }
    .presentationDetents([.medium, .large])
  }
}
