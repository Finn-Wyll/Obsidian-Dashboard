import Foundation
import UIKit
import WebKit

struct BridgeError: LocalizedError {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { message }
}

/// The engine's file system. The page asks for vault files over the "fs"
/// message handler and gets each answer as a promise. Paths are always
/// vault-relative; nothing outside the open vault can be touched.
final class FileBridge: NSObject, WKScriptMessageHandlerWithReply {
  /// The open vault's folder (security-scoped access is held by VaultLibrary).
  var root: URL?

  private let queue = DispatchQueue(label: "app.inkwell.files", qos: .userInitiated, attributes: .concurrent)

  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping (Any?, String?) -> Void
  ) {
    guard let body = message.body as? [String: Any], let method = body["method"] as? String else {
      replyHandler(nil, "Bad request")
      return
    }
    let args = body["args"] as? [String: Any] ?? [:]
    if method == "share" {
      MainActor.assumeIsolated { share(args, reply: replyHandler) }
      return
    }
    queue.async {
      do {
        let out = try self.handle(method, args)
        DispatchQueue.main.async { replyHandler(out, nil) }
      } catch {
        DispatchQueue.main.async { replyHandler(nil, error.localizedDescription) }
      }
    }
  }

  // MARK: Paths

  func resolve(_ rel: String) throws -> URL {
    guard let root else { throw BridgeError("No vault is open.") }
    let clean = rel.split(separator: "/").filter { $0 != "." && !$0.isEmpty }
    if clean.contains("..") { throw BridgeError("That path is outside the vault.") }
    return clean.reduce(root) { $0.appendingPathComponent(String($1)) }
  }

  private func relative(_ url: URL) -> String {
    guard let root else { return url.lastPathComponent }
    let base = root.standardizedFileURL.resolvingSymlinksInPath().pathComponents
    let parts = url.standardizedFileURL.resolvingSymlinksInPath().pathComponents
    return parts.dropFirst(base.count).joined(separator: "/")
  }

  private static func mtime(_ url: URL) -> Double {
    let date = (try? url.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? Date()
    return (date.timeIntervalSince1970 * 1000).rounded()
  }

  /// iCloud keeps files it hasn't downloaded as ".Name.md.icloud".
  private static func placeholderTarget(_ url: URL) -> URL? {
    let name = url.lastPathComponent
    guard name.hasPrefix("."), name.hasSuffix(".icloud") else { return nil }
    return url.deletingLastPathComponent().appendingPathComponent(String(name.dropFirst().dropLast(".icloud".count)))
  }

  // MARK: Reading and writing (coordinated, so iCloud and other apps see consistent files)

  static func coordinatedRead(_ url: URL) throws -> Data {
    var result: Result<Data, Error> = .failure(BridgeError("Couldn't read \(url.lastPathComponent)."))
    var coordError: NSError?
    NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &coordError) { real in
      result = Result { try Data(contentsOf: real) }
    }
    if let coordError { throw coordError }
    return try result.get()
  }

  private static func coordinatedWrite(_ data: Data, to url: URL) throws {
    var failure: Error?
    var coordError: NSError?
    NSFileCoordinator().coordinate(writingItemAt: url, options: .forReplacing, error: &coordError) { real in
      do {
        try FileManager.default.createDirectory(at: real.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: real, options: .atomic)
      } catch { failure = error }
    }
    if let coordError { throw coordError }
    if let failure { throw failure }
  }

  private static func coordinatedMove(_ from: URL, _ to: URL) throws {
    var failure: Error?
    var coordError: NSError?
    NSFileCoordinator().coordinate(writingItemAt: from, options: .forMoving, writingItemAt: to, options: .forReplacing, error: &coordError) {
      a, b in
      do {
        try FileManager.default.createDirectory(at: b.deletingLastPathComponent(), withIntermediateDirectories: true)
        try FileManager.default.moveItem(at: a, to: b)
      } catch { failure = error }
    }
    if let coordError { throw coordError }
    if let failure { throw failure }
  }

  // MARK: Methods

  private func handle(_ method: String, _ args: [String: Any]) throws -> Any {
    let fm = FileManager.default
    func arg(_ key: String) -> String { args[key] as? String ?? "" }

    switch method {
    case "openVault":
      guard let root else { throw BridgeError("No vault is open.") }
      try VaultLibrary.makeObsidianVault(root)
      return ["id": root.path, "name": root.lastPathComponent, "path": root.path]

    case "listFiles":
      return walk().map { entry in
        ["path": entry.path, "name": entry.name, "kind": entry.folder ? "folder" : "file", "mtime": entry.mtime, "size": entry.size] as [String: Any]
      }

    case "readNotes":
      let notes = walk().filter { !$0.folder && ($0.path.lowercased().hasSuffix(".md") || $0.path.lowercased().hasSuffix(".base")) && $0.size <= 4 << 20 }
      // Read in parallel: a vault in iCloud can be slow per file.
      var out = [[String: Any]?](repeating: nil, count: notes.count)
      let lock = NSLock()
      DispatchQueue.concurrentPerform(iterations: notes.count) { i in
        let n = notes[i]
        guard let data = try? Self.coordinatedRead(n.url), let text = String(data: data, encoding: .utf8) else { return }
        lock.lock()
        out[i] = ["path": n.path, "content": text, "mtime": Self.mtime(n.url)]
        lock.unlock()
      }
      return out.compactMap { $0 }

    case "readText":
      let data = try Self.coordinatedRead(try resolve(arg("path")))
      guard let text = String(data: data, encoding: .utf8) else { throw BridgeError("That file isn't text.") }
      return text

    case "writeText":
      let url = try resolve(arg("path"))
      try Self.coordinatedWrite(Data(arg("content").utf8), to: url)
      return Self.mtime(url)

    case "writeBinary":
      guard let data = Data(base64Encoded: arg("base64")) else { throw BridgeError("Bad file data.") }
      try Self.coordinatedWrite(data, to: try resolve(arg("path")))
      return NSNull()

    case "createFolder":
      try fm.createDirectory(at: try resolve(arg("path")), withIntermediateDirectories: true)
      return NSNull()

    case "rename":
      let from = try resolve(arg("from"))
      let to = try resolve(arg("to"))
      if fm.fileExists(atPath: to.path) && from.path.lowercased() != to.path.lowercased() {
        throw BridgeError("“\(arg("to"))” already exists.")
      }
      if from.path.lowercased() == to.path.lowercased() && from.path != to.path {
        // A change of letter case only: go through a temporary name.
        let temp = from.deletingLastPathComponent().appendingPathComponent(".inkwell-\(UUID().uuidString)")
        try Self.coordinatedMove(from, temp)
        try Self.coordinatedMove(temp, to)
      } else {
        try Self.coordinatedMove(from, to)
      }
      return NSNull()

    case "trash":
      // Same as Obsidian's "Move to Obsidian trash": <vault>/.trash.
      guard let root else { throw BridgeError("No vault is open.") }
      let src = try resolve(arg("path"))
      let trash = root.appendingPathComponent(".trash", isDirectory: true)
      try fm.createDirectory(at: trash, withIntermediateDirectories: true)
      let name = src.lastPathComponent
      var dst = trash.appendingPathComponent(name)
      var n = 1
      while fm.fileExists(atPath: dst.path) {
        let ext = (name as NSString).pathExtension
        let stem = (name as NSString).deletingPathExtension
        dst = trash.appendingPathComponent(ext.isEmpty ? "\(stem) \(n)" : "\(stem) \(n).\(ext)")
        n += 1
      }
      try Self.coordinatedMove(src, dst)
      return ".trash/" + dst.lastPathComponent

    case "readConfig":
      let name = arg("name")
      guard let root, !name.contains("/") else { return NSNull() }
      let url = root.appendingPathComponent(".obsidian").appendingPathComponent(name)
      guard let data = try? Self.coordinatedRead(url), let text = String(data: data, encoding: .utf8) else { return NSNull() }
      return text

    case "writeConfig":
      let name = arg("name")
      guard let root, !name.isEmpty, !name.contains("/"), !name.hasPrefix(".") else { throw BridgeError("Invalid settings file name") }
      try Self.coordinatedWrite(Data(arg("content").utf8), to: root.appendingPathComponent(".obsidian").appendingPathComponent(name))
      return NSNull()

    default:
      throw BridgeError("Unknown file operation \(method)")
    }
  }

  private struct Entry {
    let url: URL
    let path: String
    let name: String
    let folder: Bool
    let mtime: Double
    let size: Int
  }

  /// Everything in the vault except hidden files and folders (.obsidian, .trash).
  /// Files iCloud hasn't downloaded yet are listed under their real name and
  /// fetched in the background.
  private func walk() -> [Entry] {
    guard let root else { return [] }
    let keys: [URLResourceKey] = [.isDirectoryKey, .contentModificationDateKey, .fileSizeKey]
    guard let walker = FileManager.default.enumerator(at: root, includingPropertiesForKeys: keys, options: []) else { return [] }
    var out: [Entry] = []
    var pending: [URL] = []
    for case let url as URL in walker {
      let name = url.lastPathComponent
      if let real = Self.placeholderTarget(url) {
        if real.lastPathComponent.hasPrefix(".") { continue }
        pending.append(real)
        out.append(Entry(url: real, path: relative(real), name: real.lastPathComponent, folder: false, mtime: Self.mtime(url), size: 0))
        continue
      }
      if name.hasPrefix(".") {
        walker.skipDescendants()
        continue
      }
      let values = try? url.resourceValues(forKeys: Set(keys))
      let folder = values?.isDirectory ?? false
      out.append(
        Entry(
          url: url, path: relative(url), name: name, folder: folder,
          mtime: ((values?.contentModificationDate ?? Date()).timeIntervalSince1970 * 1000).rounded(),
          size: values?.fileSize ?? 0
        ))
    }
    for url in pending { try? FileManager.default.startDownloadingUbiquitousItem(at: url) }
    return out
  }

  // MARK: Sharing (export)

  @MainActor
  private func share(_ args: [String: Any], reply: @escaping (Any?, String?) -> Void) {
    guard let data = Data(base64Encoded: args["base64"] as? String ?? "") else { return reply(nil, "Bad file data.") }
    let name = (args["name"] as? String ?? "Export").replacingOccurrences(of: "/", with: "-")
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
    let file = dir.appendingPathComponent(name)
    do {
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      try data.write(to: file)
    } catch {
      return reply(nil, error.localizedDescription)
    }
    let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
    sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: dir) }
    guard let top = UIApplication.shared.topViewController else { return reply(nil, "Nothing to share from.") }
    sheet.popoverPresentationController?.sourceView = top.view
    sheet.popoverPresentationController?.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.midY, width: 0, height: 0)
    top.present(sheet, animated: true)
    reply(NSNull(), nil)
  }
}

extension UIApplication {
  /// The frontmost view controller, for presenting system sheets.
  @MainActor
  var topViewController: UIViewController? {
    let scene = connectedScenes.compactMap { $0 as? UIWindowScene }.first { $0.activationState == .foregroundActive }
      ?? connectedScenes.compactMap { $0 as? UIWindowScene }.first
    var top = scene?.windows.first(where: \.isKeyWindow)?.rootViewController
    while let next = top?.presentedViewController { top = next }
    return top
  }
}
