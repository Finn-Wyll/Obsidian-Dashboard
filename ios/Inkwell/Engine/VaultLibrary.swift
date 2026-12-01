import Foundation
import SwiftUI

struct VaultRef: Identifiable, Hashable {
  let url: URL
  var id: String { url.path }
  var name: String { url.lastPathComponent }
  /// Lives in the app's own folder (Files › On My iPhone › Inkwell).
  var isLocal: Bool { url.standardizedFileURL.path.hasPrefix(VaultLibrary.documents.standardizedFileURL.path) }
}

/// The vaults this phone can open. Folders picked from Files (iCloud Drive,
/// Obsidian's folder, another app's storage) are remembered with
/// security-scoped bookmarks, so access survives relaunches.
@MainActor
final class VaultLibrary: ObservableObject {
  static let shared = VaultLibrary()
  nonisolated static let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]

  // Same keys as the earlier app, so its vaults are still there after upgrading.
  private let bookmarksKey = "inkwell.folderBookmarks"
  private let lastKey = "inkwell.lastVault"

  @Published private(set) var vaults: [VaultRef] = []
  @Published private(set) var current: VaultRef?
  @Published private(set) var loading = false
  @Published var error: String?

  /// Folders whose access we started this launch (released only when forgotten).
  private var accessing: [String: URL] = [:]

  init() { reload() }

  // MARK: Listing

  func reload() {
    var found: [String: VaultRef] = [:]
    var saved = UserDefaults.standard.dictionary(forKey: bookmarksKey) as? [String: Data] ?? [:]
    for (key, data) in saved {
      var stale = false
      guard let url = try? URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale) else {
        saved.removeValue(forKey: key)
        continue
      }
      if accessing[url.path] == nil, url.startAccessingSecurityScopedResource() { accessing[url.path] = url }
      if stale, let fresh = try? url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil) {
        saved.removeValue(forKey: key)
        saved[url.path] = fresh
      }
      found[url.path] = VaultRef(url: url)
    }
    UserDefaults.standard.set(saved, forKey: bookmarksKey)
    // Folders in the app's own storage are vaults too.
    let local = (try? FileManager.default.contentsOfDirectory(at: Self.documents, includingPropertiesForKeys: [.isDirectoryKey])) ?? []
    for url in local where !url.lastPathComponent.hasPrefix(".") && (try? url.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory == true {
      found[url.path] = VaultRef(url: url)
    }
    vaults = found.values.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
  }

  /// The vault opened last time, if it's still reachable.
  var lastVault: VaultRef? {
    guard let path = UserDefaults.standard.string(forKey: lastKey) else { return nil }
    return vaults.first { $0.url.path == path }
  }

  // MARK: Adding

  /// A folder picked in Files: keep access to it and open it.
  func add(pickedFolder url: URL) async {
    let ok = url.startAccessingSecurityScopedResource()
    if ok { accessing[url.path] = url }
    do {
      let data = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
      var saved = UserDefaults.standard.dictionary(forKey: bookmarksKey) as? [String: Data] ?? [:]
      saved[url.path] = data
      UserDefaults.standard.set(saved, forKey: bookmarksKey)
    } catch {
      // Access still works for this launch; it just won't be remembered.
    }
    reload()
    await open(VaultRef(url: url))
  }

  /// A new, empty vault in the app's own folder.
  func create(named name: String) async {
    let clean = name.replacingOccurrences(of: "/", with: "-").trimmingCharacters(in: .whitespacesAndNewlines)
    guard !clean.isEmpty else { return }
    let url = Self.documents.appendingPathComponent(clean, isDirectory: true)
    if FileManager.default.fileExists(atPath: url.path) {
      error = "There's already a vault called “\(clean)”."
      return
    }
    do {
      try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
      try Self.makeObsidianVault(url)
      let welcome = "Write anything here. Type / for blocks, [[ to link a page.\n"
      try Data(welcome.utf8).write(to: url.appendingPathComponent("Welcome.md"))
    } catch {
      self.error = error.localizedDescription
      return
    }
    reload()
    await open(VaultRef(url: url))
  }

  /// Removes a vault from the list. Files are left alone.
  func forget(_ vault: VaultRef) {
    var saved = UserDefaults.standard.dictionary(forKey: bookmarksKey) as? [String: Data] ?? [:]
    saved.removeValue(forKey: vault.url.path)
    UserDefaults.standard.set(saved, forKey: bookmarksKey)
    accessing[vault.url.path]?.stopAccessingSecurityScopedResource()
    accessing.removeValue(forKey: vault.url.path)
    if current == vault { close() }
    reload()
  }

  // MARK: Opening

  func open(_ vault: VaultRef) async {
    current = vault
    UserDefaults.standard.set(vault.url.path, forKey: lastKey)
    await load(vault)
  }

  /// (Re)loads the vault into the engine.
  func load(_ vault: VaultRef) async {
    loading = true
    error = nil
    Engine.shared.files.root = vault.url
    do {
      struct Opened: Decodable { let name: String? }
      _ = try await Engine.shared.call("openVault", ["path": vault.url.path, "name": vault.name], as: Opened.self)
    } catch {
      self.error = Engine.describe(error)
      current = nil
    }
    loading = false
  }

  func close() {
    current = nil
    UserDefaults.standard.removeObject(forKey: lastKey)
    Task { await Engine.shared.run("closeVault") }
  }

  /// Obsidian treats a folder as a vault once it has a `.obsidian` folder.
  nonisolated static func makeObsidianVault(_ root: URL) throws {
    let config = root.appendingPathComponent(".obsidian", isDirectory: true)
    guard !FileManager.default.fileExists(atPath: config.path) else { return }
    try FileManager.default.createDirectory(at: config, withIntermediateDirectories: true)
    try Data("{}\n".utf8).write(to: config.appendingPathComponent("app.json"))
  }
}
