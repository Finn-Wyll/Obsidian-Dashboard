import Foundation
import Tauri
import UIKit
import UniformTypeIdentifiers
import WebKit

struct ForgetArgs: Decodable {
  let path: String
}

/// Lets the user pick a vault folder (for example iCloud Drive > Obsidian > My Vault)
/// and keeps access to it across launches with security-scoped bookmarks.
class FolderAccessPlugin: Plugin, UIDocumentPickerDelegate {
  private let storeKey = "inkwell.folderBookmarks"
  private var pending: Invoke?
  /// Folders we started accessing this launch, kept so access isn't released.
  private var active: [String: URL] = [:]

  private func saved() -> [String: Data] {
    return UserDefaults.standard.dictionary(forKey: storeKey) as? [String: Data] ?? [:]
  }

  private func save(_ value: [String: Data]) {
    UserDefaults.standard.set(value, forKey: storeKey)
  }

  @objc public func pick(_ invoke: Invoke) {
    DispatchQueue.main.async {
      let picker = UIDocumentPickerViewController(forOpeningContentTypes: [UTType.folder])
      picker.delegate = self
      picker.allowsMultipleSelection = false
      self.pending = invoke
      self.manager.viewController?.present(picker, animated: true, completion: nil)
    }
  }

  public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    guard let invoke = pending else { return }
    pending = nil
    guard let url = urls.first else {
      invoke.resolve(["folder": nil])
      return
    }
    guard url.startAccessingSecurityScopedResource() else {
      invoke.reject("iOS did not allow access to that folder.")
      return
    }
    active[url.path] = url
    do {
      let data = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
      var all = saved()
      all[url.path] = data
      save(all)
    } catch {
      // Access still works for this launch; it just won't be remembered.
    }
    downloadPlaceholders(url)
    invoke.resolve(["folder": ["path": url.path, "name": url.lastPathComponent]])
  }

  public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    pending?.resolve(["folder": nil])
    pending = nil
  }

  @objc public func restore(_ invoke: Invoke) {
    var all = saved()
    var folders: [[String: String]] = []
    for (key, data) in all {
      var stale = false
      guard
        let url = try? URL(
          resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale)
      else {
        all.removeValue(forKey: key)
        continue
      }
      if active[url.path] == nil {
        guard url.startAccessingSecurityScopedResource() else { continue }
        active[url.path] = url
      }
      if stale, let fresh = try? url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil) {
        all.removeValue(forKey: key)
        all[url.path] = fresh
      }
      downloadPlaceholders(url)
      folders.append(["path": url.path, "name": url.lastPathComponent])
    }
    save(all)
    invoke.resolve(["folders": folders])
  }

  @objc public func forget(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(ForgetArgs.self)
    var all = saved()
    all.removeValue(forKey: args.path)
    save(all)
    active[args.path]?.stopAccessingSecurityScopedResource()
    active.removeValue(forKey: args.path)
    invoke.resolve()
  }

  /// Bookmark a folder inside one we already have access to (e.g. a new vault).
  @objc public func remember(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(ForgetArgs.self)
    let url = URL(fileURLWithPath: args.path, isDirectory: true)
    do {
      let data = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
      var all = saved()
      all[url.path] = data
      save(all)
      invoke.resolve()
    } catch {
      invoke.reject("Couldn't keep access to \(url.lastPathComponent): \(error.localizedDescription)")
    }
  }

  /// iCloud keeps some files as ".Name.md.icloud" placeholders until they are
  /// opened. Ask iOS to download them so the vault is complete.
  private func downloadPlaceholders(_ root: URL) {
    DispatchQueue.global(qos: .utility).async {
      let fm = FileManager.default
      guard let walker = fm.enumerator(at: root, includingPropertiesForKeys: nil) else { return }
      for case let file as URL in walker {
        let name = file.lastPathComponent
        if name.hasPrefix(".") && name.hasSuffix(".icloud") {
          let real = file.deletingLastPathComponent()
            .appendingPathComponent(String(name.dropFirst().dropLast(".icloud".count)))
          try? fm.startDownloadingUbiquitousItem(at: real)
        }
      }
    }
  }
}

@_cdecl("init_plugin_folder_access")
func initPlugin() -> Plugin {
  return FolderAccessPlugin()
}
