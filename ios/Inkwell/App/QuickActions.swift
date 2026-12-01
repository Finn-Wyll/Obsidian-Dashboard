import SwiftUI
import UIKit

/// Long-press the app icon: Jot, New Page, and a page from each of your first
/// templates. The menu is rebuilt whenever the templates change.
@MainActor
enum QuickActions {
  /// An action chosen before the vault was ready (a cold launch from the icon).
  private static var pending: UIApplicationShortcutItem?
  /// Set by the app once a vault is open; runs the action.
  static var handler: ((UIApplicationShortcutItem) -> Void)? {
    didSet { flush() }
  }

  static func receive(_ item: UIApplicationShortcutItem) {
    if let handler { handler(item) } else { pending = item }
  }

  static func flush() {
    guard let handler, let item = pending else { return }
    pending = nil
    handler(item)
  }

  /// Publishes the icon menu: templates first (most useful), then the basics.
  static func update(templates: [TemplatesInfo.Item]) {
    var items: [UIApplicationShortcutItem] = templates.prefix(2).map { t in
      UIApplicationShortcutItem(
        type: "template",
        localizedTitle: "New \(t.name)",
        localizedSubtitle: "From template",
        icon: UIApplicationShortcutIcon(systemImageName: t.symbol ?? "doc.on.doc"),
        userInfo: ["path": t.path as NSString]
      )
    }
    items.append(UIApplicationShortcutItem(type: "new", localizedTitle: "New Page", localizedSubtitle: nil, icon: UIApplicationShortcutIcon(systemImageName: "square.and.pencil")))
    items.append(UIApplicationShortcutItem(type: "jot", localizedTitle: "Jot", localizedSubtitle: "Add to today’s note", icon: UIApplicationShortcutIcon(systemImageName: "text.badge.plus")))
    UIApplication.shared.shortcutItems = items
  }
}

/// Hands icon quick actions to SwiftUI (a SwiftUI app gets them through its scene delegate).
final class AppDelegate: NSObject, UIApplicationDelegate {
  func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
    if let item = options.shortcutItem {
      MainActor.assumeIsolated { QuickActions.receive(item) }
    }
    let config = UISceneConfiguration(name: nil, sessionRole: session.role)
    config.delegateClass = SceneDelegate.self
    return config
  }
}

final class SceneDelegate: NSObject, UIWindowSceneDelegate {
  func windowScene(_ windowScene: UIWindowScene, performActionFor item: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
    MainActor.assumeIsolated { QuickActions.receive(item) }
    completionHandler(true)
  }
}
