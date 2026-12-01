import Foundation

/// Screenshot runs (ios/preview.sh, launched with -InkwellPreview YES): tells
/// the script when the screen it asked for has its content, instead of the
/// script waiting a fixed time. Does nothing in normal use.
@MainActor
enum PreviewSignal {
  private static let on = UserDefaults.standard.bool(forKey: "InkwellPreview")
  private static var sent = false

  /// A screen finished loading. The first call after launch wins.
  static func ready() {
    guard on, !sent else { return }
    sent = true
    Task {
      // Let SwiftUI commit the frame that shows it.
      // Let SwiftUI commit the frame (and a skin chosen at launch settle in).
      let skin = UserDefaults.standard.string(forKey: "InkwellSkin") != nil
      try? await Task.sleep(for: .milliseconds(skin ? 1200 : 300))
      let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent(".preview-ready")
      try? Data().write(to: url)
    }
  }

  /// Screens that open a page or the graph wait for it instead.
  static var waitsForPage: Bool { on && UserDefaults.standard.string(forKey: "InkwellOpen") != nil }
}
