import SwiftUI
import UIKit
import WebKit

/// A place on a native screen where the shared engine web view appears (the
/// page editor or the graph). There is only one web view, so when a screen
/// appears it takes the view over, and the screen it came from keeps a
/// snapshot. Navigation transitions then show real content on both sides,
/// and the live view fades in once the engine has drawn this screen's page.
struct WebSlot: UIViewControllerRepresentable {
  /// What this slot shows: a page path, or "graph".
  let key: String
  /// Asks the engine to show it.
  let show: () -> Void

  func makeUIViewController(context: Context) -> WebSlotController {
    let c = WebSlotController()
    c.key = key
    c.show = show
    return c
  }

  func updateUIViewController(_ c: WebSlotController, context: Context) {
    let changed = c.key != key
    c.key = key
    c.show = show
    if changed, c.ownsWebView { c.adopt() }
  }
}

final class WebSlotController: UIViewController {
  var key = ""
  var show: () -> Void = {}

  /// The slot holding the web view right now.
  private static weak var active: WebSlotController?
  /// What the engine last finished drawing.
  private static var drawn: String?

  private var snapshot: UIView?
  private var revealTimer: Timer?

  var ownsWebView: Bool { Engine.shared.webView.superview === view }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .clear
    view.clipsToBounds = true
    Engine.shared.onShown = { key in WebSlotController.didShow(key) }
  }

  override func viewWillAppear(_ animated: Bool) {
    super.viewWillAppear(animated)
    adopt()
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    // An interactive back swipe that was cancelled: take the view back.
    if !ownsWebView { adopt() }
  }

  /// Takes the web view over and asks the engine for this slot's content.
  func adopt() {
    let web = Engine.shared.webView
    if let other = web.superview?.next as? WebSlotController, other !== self { other.freeze() }
    if web.superview !== view {
      web.removeFromSuperview()
      web.frame = view.bounds
      web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      view.insertSubview(web, at: 0)
    }
    Self.active = self
    if Self.drawn == key {
      reveal(animated: false)
      return
    }
    // Until the engine has drawn this page, show our snapshot (or nothing).
    web.alpha = 0
    Self.drawn = nil
    show()
    revealTimer?.invalidate()
    revealTimer = Timer.scheduledTimer(withTimeInterval: 1.2, repeats: false) { [weak self] _ in
      MainActor.assumeIsolated { self?.reveal(animated: true) }
    }
  }

  /// Leaves a picture of the current content behind while the view is elsewhere.
  func freeze() {
    guard ownsWebView, let snap = Engine.shared.webView.snapshotView(afterScreenUpdates: false) else { return }
    snapshot?.removeFromSuperview()
    snap.frame = view.bounds
    snap.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    view.addSubview(snap)
    snapshot = snap
  }

  /// The shown page was renamed: it's still drawn, under its new path.
  static func noteMoved(from: String, to: String) {
    if drawn == from { drawn = to }
  }

  private static func didShow(_ key: String) {
    drawn = key
    guard let slot = active, slot.key == key else { return }
    // One more frame so the page has painted.
    DispatchQueue.main.async { slot.reveal(animated: true) }
  }

  private func reveal(animated: Bool) {
    revealTimer?.invalidate()
    revealTimer = nil
    guard ownsWebView else { return }
    let web = Engine.shared.webView
    let snap = snapshot
    snapshot = nil
    if !animated || UIAccessibility.isReduceMotionEnabled {
      web.alpha = 1
      snap?.removeFromSuperview()
      return
    }
    UIView.animate(withDuration: 0.16, delay: 0, options: [.curveEaseOut, .allowUserInteraction]) {
      web.alpha = 1
      snap?.alpha = 0
    } completion: { _ in
      snap?.removeFromSuperview()
    }
  }
}
