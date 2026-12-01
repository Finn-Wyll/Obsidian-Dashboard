import SwiftUI
import UIKit

/// The active skin, worn by the native screens: page colours, cards, type,
/// corner shape, icons and the home-screen icon. Paper (the default skin)
/// stays plain iOS; the other skins restyle everything around the page.
struct Theme {
  enum Slot {
    case today, pages, tasks, graph, folder, page, base, jot, daily, bookmark, newPage, vaults
  }

  var skin = "paper"
  /// False for Paper: use the system's own colours and shapes.
  var styled = false
  var bg = Color(uiColor: .systemGroupedBackground)
  var surface = Color(uiColor: .secondarySystemGroupedBackground)
  var subtle = Color(uiColor: .tertiarySystemGroupedBackground)
  var text = Color.primary
  var text2 = Color.secondary
  var border = Color(uiColor: .separator)
  var accent = Color.accentColor
  var accentText = Color.white
  /// The skin's "selected" fill (Level Up's yellow, Glam's pink wash).
  var active = Color.accentColor.opacity(0.15)
  var dark = false
  var radius: CGFloat = 18
  var design: Font.Design = .default
  var titleWeight: Font.Weight = .bold

  init() {}

  init(settings: EngineSettings?) {
    guard let settings else { return }
    skin = settings.skin
    accent = settings.accentColor
    dark = settings.effective == "dark"
    guard skin != "paper", let t = settings.theme else { return }
    styled = true
    bg = Color(css: t.bg) ?? bg
    surface = Color(css: t.elevated) ?? surface
    subtle = Color(css: t.subtle) ?? subtle
    text = Color(css: t.text) ?? text
    text2 = Color(css: t.text2) ?? text2
    border = Color(css: t.borderStrong) ?? Color(css: t.border) ?? border
    accent = Color(css: t.accent) ?? accent
    accentText = Color(css: t.accentText) ?? accentText
    active = t.active.flatMap { Color(css: $0) } ?? accent.opacity(0.15)
    radius = CGFloat(t.radius) + (t.radius > 0 ? 6 : 0)
    let font = (t.fontUi + " " + t.fontDisplay).lowercased()
    design = font.contains("mono") ? .monospaced : font.contains("rounded") ? .rounded : font.contains("serif") && !font.contains("sans-serif") ? .serif : .default
    titleWeight = skin == "levelup" ? .black : skin == "glam" ? .heavy : .bold
  }

  /// Section titles in the skin's voice (Redline shouts in capitals).
  func title(_ s: String) -> String { skin == "redline" ? s.uppercased() : s }

  /// Comic-panel skins draw ink outlines round their cards.
  var inked: Bool { skin == "levelup" }

  /// Each skin's own set of SF Symbols.
  func icon(_ slot: Slot) -> String {
    switch (skin, slot) {
    case ("redline", .today): return "scope"
    case ("redline", .pages): return "terminal"
    case ("redline", .tasks): return "target"
    case ("redline", .folder): return "square.stack.3d.up.fill"
    case ("redline", .page): return "doc.plaintext"
    case ("redline", .jot): return "chevron.left.forwardslash.chevron.right"
    case ("redline", .daily): return "sun.max.trianglebadge.exclamationmark"
    case ("redline", .vaults): return "cpu"

    case ("levelup", .today): return "flag.checkered"
    case ("levelup", .pages): return "book.closed"
    case ("levelup", .tasks): return "trophy"
    case ("levelup", .folder): return "shippingbox.fill"
    case ("levelup", .page): return "doc.richtext"
    case ("levelup", .jot): return "bolt.fill"
    case ("levelup", .daily): return "star.fill"
    case ("levelup", .bookmark): return "star.circle.fill"
    case ("levelup", .vaults): return "gamecontroller"

    case ("glam", .today): return "sparkles"
    case ("glam", .pages): return "heart.text.square"
    case ("glam", .tasks): return "checkmark.seal"
    case ("glam", .folder): return "heart.circle.fill"
    case ("glam", .page): return "heart.text.square"
    case ("glam", .jot): return "wand.and.stars"
    case ("glam", .daily): return "sun.max.fill"
    case ("glam", .bookmark): return "heart.fill"
    case ("glam", .vaults): return "sparkles.rectangle.stack"

    case (_, .today): return "sun.horizon"
    case (_, .pages): return "doc.text"
    case (_, .tasks): return "checklist"
    case (_, .graph): return "point.3.connected.trianglepath.dotted"
    case (_, .folder): return "folder.fill"
    case (_, .page): return "doc.text"
    case (_, .base): return "tablecells"
    case (_, .jot): return "square.and.pencil"
    case (_, .daily): return "sun.horizon.fill"
    case (_, .bookmark): return "bookmark.fill"
    case (_, .newPage): return "plus"
    case (_, .vaults): return "books.vertical"
    }
  }

  /// The home-screen icon for each skin (Assets.xcassets, ios/icons/make_icons.py).
  var appIcon: String? {
    switch skin {
    case "redline": return "AppIcon-Redline"
    case "levelup": return "AppIcon-LevelUp"
    case "glam": return "AppIcon-Glam"
    default: return nil
    }
  }
}

private struct ThemeKey: EnvironmentKey {
  static let defaultValue = Theme()
}

extension EnvironmentValues {
  var theme: Theme {
    get { self[ThemeKey.self] }
    set { self[ThemeKey.self] = newValue }
  }
}

extension View {
  /// Puts the skin on everything below: type, text colour, accent.
  func themed(_ theme: Theme) -> some View {
    environment(\.theme, theme)
      .fontDesign(theme.design)
      .tint(theme.accent)
      .modifier(ThemeText(theme: theme))
  }

  /// A list in the skin's colours (Paper keeps the system look).
  func themedList(_ theme: Theme) -> some View {
    modifier(ThemedList(theme: theme))
  }

  /// A list row's background in the skin's card colour.
  func themedRow(_ theme: Theme) -> some View {
    modifier(ThemedRow(theme: theme))
  }

  /// A card (Today's recent pages, the vault deck) in the skin's shape.
  func themedCard(_ theme: Theme, fill: Color? = nil) -> some View {
    modifier(ThemedCard(theme: theme, fill: fill))
  }
}

private struct ThemeText: ViewModifier {
  let theme: Theme
  func body(content: Content) -> some View {
    if theme.styled { content.foregroundStyle(theme.text) } else { content }
  }
}

private struct ThemedList: ViewModifier {
  let theme: Theme
  func body(content: Content) -> some View {
    if theme.styled {
      content
        .scrollContentBackground(.hidden)
        .background { SkinBackdrop(theme: theme) }
    } else {
      content
    }
  }
}

private struct ThemedRow: ViewModifier {
  let theme: Theme
  func body(content: Content) -> some View {
    if theme.styled { content.listRowBackground(theme.surface) } else { content }
  }
}

private struct ThemedCard: ViewModifier {
  let theme: Theme
  let fill: Color?
  func body(content: Content) -> some View {
    let shape: AnyShape = theme.skin == "redline"
      ? AnyShape(CutCorners(cut: 12))
      : AnyShape(RoundedRectangle(cornerRadius: theme.styled ? theme.radius : 18, style: .continuous))
    content
      .background(fill ?? (theme.styled ? theme.surface : Color(uiColor: .secondarySystemGroupedBackground)), in: shape)
      .overlay {
        if theme.inked {
          shape.stroke(theme.text, lineWidth: 2.5)
        } else if theme.styled {
          shape.stroke(theme.border, lineWidth: 1)
        }
      }
      .background {
        if theme.inked { shape.fill(theme.text).offset(x: 4, y: 4) }
      }
      .contentShape(shape)
  }
}

/// Switches the home-screen icon to match the skin.
@MainActor
func applyAppIcon(for theme: Theme) {
  let app = UIApplication.shared
  guard app.supportsAlternateIcons, app.alternateIconName != theme.appIcon else { return }
  app.setAlternateIconName(theme.appIcon) { _ in }
}
