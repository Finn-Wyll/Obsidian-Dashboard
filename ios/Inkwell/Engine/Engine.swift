import SwiftUI
import UIKit
import UniformTypeIdentifiers
import WebKit

/// Hosts Inkwell's engine: one long-lived web view that runs the vault (the
/// same TypeScript as the Mac app) and shows the page editor. Every native
/// screen asks it questions with `call`, and it reports back through events.
@MainActor
final class Engine: NSObject, ObservableObject {
  static let shared = Engine()

  let webView: WKWebView
  let files = FileBridge()

  /// The page finished loading and `window.inkwell` is there.
  @Published private(set) var ready = false
  /// Bumped whenever the vault changes, so lists reload.
  @Published private(set) var revision = 0
  @Published var toast: ToastItem?
  @Published var settings: EngineSettings?

  /// A link was tapped in the page (or a node in the graph).
  var onOpen: ((String) -> Void)?
  /// A tag was tapped: search for it.
  var onSearch: ((String) -> Void)?
  /// The shown page was renamed or moved.
  var onMoved: ((String, String) -> Void)?
  /// The page the editor finished showing (WebSlot fades it in).
  var onShown: ((String) -> Void)?

  private var readyWaiters: [CheckedContinuation<Void, Never>] = []
  private var pinOffset: NSKeyValueObservation?

  override init() {
    let config = WKWebViewConfiguration()
    let controller = WKUserContentController()
    config.userContentController = controller
    // The same origin the earlier app used, so its settings, recents and page
    // history carry over after the upgrade.
    config.setURLSchemeHandler(AppSchemeHandler(), forURLScheme: "tauri")
    config.setURLSchemeHandler(VaultSchemeHandler(files: files), forURLScheme: "inkwell-vault")
    config.websiteDataStore = .default()
    config.allowsInlineMediaPlayback = true
    config.dataDetectorTypes = []
    config.defaultWebpagePreferences.allowsContentJavaScript = true

    webView = WKWebView(frame: .zero, configuration: config)
    super.init()

    controller.add(EventRelay(engine: self), name: "events")
    controller.addScriptMessageHandler(files, contentWorld: .page, name: "fs")

    webView.isOpaque = false
    webView.backgroundColor = .clear
    webView.scrollView.backgroundColor = .clear
    webView.scrollView.contentInsetAdjustmentBehavior = .never
    webView.scrollView.bounces = false
    webView.allowsLinkPreview = false
    webView.navigationDelegate = self
    #if DEBUG
      if #available(iOS 16.4, *) { webView.isInspectable = true }
    #endif
    webView.hideInputAccessory()
    webView.load(URLRequest(url: URL(string: "tauri://localhost/embed.html")!))

    // The page scrolls inside itself; WebKit sometimes shifts the whole page up
    // to reveal the caret, which carries the keyboard toolbar under the keyboard.
    pinOffset = webView.scrollView.observe(\.contentOffset, options: [.new]) { sv, _ in
      if sv.contentOffset != .zero { sv.contentOffset = .zero }
    }
    // Tell the page exactly how much of it the keyboard covers.
    for name in [UIResponder.keyboardWillChangeFrameNotification, UIResponder.keyboardWillHideNotification] {
      NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] note in
        MainActor.assumeIsolated { self?.keyboardChanged(note) }
      }
    }
  }

  // MARK: Keyboard

  private func keyboardChanged(_ note: Notification) {
    var covered: CGFloat = 0
    if note.name != UIResponder.keyboardWillHideNotification,
      let end = (note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue,
      let window = webView.window
    {
      let web = webView.convert(webView.bounds, to: window.screen.coordinateSpace)
      covered = max(0, web.maxY - end.minY)
    }
    let duration = (note.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double) ?? 0.25
    webView.evaluateJavaScript("window.dispatchEvent(new CustomEvent('inkwell-keyboard', { detail: { height: \(Int(covered.rounded())), duration: \(Int(duration * 1000)) } }))")
  }

  // MARK: Calls

  /// Waits for the engine page to be ready.
  func waitUntilReady() async {
    if ready { return }
    await withCheckedContinuation { readyWaiters.append($0) }
  }

  /// Runs `window.inkwell.call(method, args)` and decodes the answer.
  func call<T: Decodable>(_ method: String, _ args: [String: Any] = [:], as type: T.Type = T.self) async throws -> T {
    await waitUntilReady()
    let raw = try await webView.callAsyncJavaScript(
      "return await window.inkwell.call(method, args)",
      arguments: ["method": method, "args": args],
      in: nil,
      contentWorld: .page
    )
    let value: Any = raw ?? NSNull()
    let data = try JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])
    return try JSONDecoder().decode(T.self, from: data)
  }

  /// A call whose answer doesn't matter; failures become a toast.
  func run(_ method: String, _ args: [String: Any] = [:]) async {
    do {
      _ = try await call(method, args, as: JSONValue.self)
    } catch {
      show(error)
    }
  }

  func show(_ error: Error) {
    toast = ToastItem(id: Int.random(in: 1...Int.max), message: Engine.describe(error), action: nil, tone: "error")
  }

  static func describe(_ error: Error) -> String {
    let ns = error as NSError
    if let message = ns.userInfo["WKJavaScriptExceptionMessage"] as? String { return message.replacingOccurrences(of: "Error: ", with: "") }
    return error.localizedDescription
  }

  func toastAction(_ id: Int) {
    webView.evaluateJavaScript("window.inkwell.toastAction(\(id))")
  }

  func refreshSettings() async {
    if let s = try? await call("settings", as: EngineSettings.self) { settings = s }
  }

  // MARK: Events

  fileprivate func handle(_ body: [String: Any]) {
    switch body["type"] as? String {
    case "ready":
      ready = true
      readyWaiters.forEach { $0.resume() }
      readyWaiters.removeAll()
      Task { await refreshSettings() }
    case "changed":
      revision &+= 1
    case "open":
      if let path = body["path"] as? String { onOpen?(path) }
    case "search":
      onSearch?(body["q"] as? String ?? "")
    case "shown":
      if let path = body["path"] as? String { onShown?(path) }
      PreviewSignal.ready()
      #if DEBUG
        if UserDefaults.standard.bool(forKey: "InkwellDump") { dumpLayout() }
      #endif
    case "moved":
      if let from = body["from"] as? String, let to = body["to"] as? String { onMoved?(from, to) }
    case "toast":
      toast = ToastItem(
        id: body["id"] as? Int ?? Int.random(in: 1...Int.max),
        message: body["message"] as? String ?? "",
        action: body["action"] as? String,
        tone: body["tone"] as? String
      )
    case "openURL":
      if let s = body["url"] as? String, let url = URL(string: s) { UIApplication.shared.open(url) }
    default:
      break
    }
  }
}

#if DEBUG
  extension Engine {
    /// Screenshot runs: write the page's layout to Documents/layout.json.
    fileprivate func dumpLayout() {
      Task {
        try? await Task.sleep(for: .seconds(3))
        let js = """
          return JSON.stringify({
            inner: [innerWidth, innerHeight], vv: [visualViewport.width, visualViewport.height, visualViewport.offsetTop],
            frame: [\(Int(webView.frame.width)), \(Int(webView.frame.height))],
            blocks: [...document.querySelectorAll('.page > *, .note-editor .bn-block-outer, .props, .static-body')].slice(0, 14)
              .map(e => [e.className.slice(0, 40), Math.round(e.getBoundingClientRect().top), Math.round(e.getBoundingClientRect().height)])
          })
          """
        if let out = try? await webView.callAsyncJavaScript(js, arguments: [:], in: nil, contentWorld: .page) as? String {
          let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("layout.json")
          try? Data(out.utf8).write(to: url)
        }
      }
    }
  }
#endif

extension Engine: WKNavigationDelegate {
  /// Web links open in Safari; the engine page itself never navigates away.
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let url = action.request.url else { return decisionHandler(.cancel) }
    if url.scheme == "tauri" || url.scheme == "inkwell-vault" || url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" {
      decisionHandler(.allow)
    } else {
      UIApplication.shared.open(url)
      decisionHandler(.cancel)
    }
  }

  /// iOS can kill the web content under memory pressure; bring it back.
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    ready = false
    webView.reload()
    Task {
      await waitUntilReady()
      if let vault = VaultLibrary.shared.current { await VaultLibrary.shared.load(vault) }
    }
  }
}

/// Forwards "events" messages without the controller keeping the engine alive twice.
private final class EventRelay: NSObject, WKScriptMessageHandler {
  weak var engine: Engine?
  init(engine: Engine) { self.engine = engine }
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    guard let body = message.body as? [String: Any] else { return }
    MainActor.assumeIsolated { engine?.handle(body) }
  }
}

// MARK: - Schemes

/// Serves the bundled engine page (Resources/web) at tauri://localhost/.
final class AppSchemeHandler: NSObject, WKURLSchemeHandler {
  private let root = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true)

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url else { return }
    var path = url.path
    if path.isEmpty || path == "/" { path = "/embed.html" }
    let file = root.appendingPathComponent(String(path.dropFirst()))
    guard file.standardizedFileURL.path.hasPrefix(root.standardizedFileURL.path), let data = try? Data(contentsOf: file) else {
      task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!)
      task.didFinish()
      return
    }
    task.didReceive(
      HTTPURLResponse(
        url: url, statusCode: 200, httpVersion: "HTTP/1.1",
        headerFields: ["Content-Type": mimeType(file), "Content-Length": "\(data.count)", "Cache-Control": "no-cache"]
      )!)
    task.didReceive(data)
    task.didFinish()
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

/// Serves files from the open vault (images, PDFs) at inkwell-vault://f/<path>.
final class VaultSchemeHandler: NSObject, WKURLSchemeHandler {
  let files: FileBridge
  init(files: FileBridge) { self.files = files }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url else { return }
    let rel = url.path.removingPercentEncoding.map { String($0.drop(while: { $0 == "/" })) } ?? ""
    guard let file = try? files.resolve(rel), let data = try? FileBridge.coordinatedRead(file) else {
      task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!)
      task.didFinish()
      return
    }
    task.didReceive(
      HTTPURLResponse(
        url: url, statusCode: 200, httpVersion: "HTTP/1.1",
        headerFields: ["Content-Type": mimeType(file), "Content-Length": "\(data.count)", "Access-Control-Allow-Origin": "*"]
      )!)
    task.didReceive(data)
    task.didFinish()
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

func mimeType(_ url: URL) -> String {
  switch url.pathExtension.lowercased() {
  case "html": return "text/html; charset=utf-8"
  case "js", "mjs": return "text/javascript; charset=utf-8"
  case "css": return "text/css; charset=utf-8"
  case "json": return "application/json"
  case "svg": return "image/svg+xml"
  case "wasm": return "application/wasm"
  case "woff2": return "font/woff2"
  case "woff": return "font/woff"
  default: return UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
  }
}

// MARK: - Keyboard

extension WKWebView {
  /// The page draws its own toolbar above the keyboard (blocks, formatting),
  /// so drop WebKit's Previous / Next / Done bar.
  func hideInputAccessory() {
    guard let content = scrollView.subviews.first(where: { String(describing: type(of: $0)).hasPrefix("WKContent") }),
      let base = object_getClass(content)
    else { return }
    let name = "\(NSStringFromClass(base))_InkwellNoAccessory"
    var subclass: AnyClass? = NSClassFromString(name)
    if subclass == nil, let made = objc_allocateClassPair(base, name, 0) {
      let none: @convention(block) (AnyObject) -> AnyObject? = { _ in nil }
      class_addMethod(made, #selector(getter: UIResponder.inputAccessoryView), imp_implementationWithBlock(none), "@@:")
      objc_registerClassPair(made)
      subclass = made
    }
    if let subclass { object_setClass(content, subclass) }
  }
}
