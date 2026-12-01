import SwiftUI

// The skin's surroundings, drawn natively: the backdrop behind every list,
// Redline's scanlines and rolling band over everything, glitching titles,
// Glam's sparkles and gloss, and a tab bar in the skin's own shape. These are
// the same effects the skins have on the Mac, rebuilt with SwiftUI (Canvas,
// TimelineView, springs), and all of them stand still with Reduce Motion.

// MARK: - Backdrop

/// Behind every list and screen: the skin's paper, with its texture.
struct SkinBackdrop: View {
  let theme: Theme
  @Environment(\.accessibilityReduceMotion) private var still

  var body: some View {
    ZStack {
      theme.bg
      switch theme.skin {
      case "redline":
        // A red vignette pooling at the edges, and film grain.
        RadialGradient(colors: [.clear, Color(red: 0.47, green: 0, blue: 0.05).opacity(0.32)], center: UnitPoint(x: 0.5, y: 0.4), startRadius: 160, endRadius: 620)
        Grain(opacity: 0.06)
      case "levelup":
        Halftone(color: theme.text.opacity(0.08), step: 9, dot: 1.25)
      case "glam":
        LinearGradient(colors: [theme.accent.opacity(theme.dark ? 0.16 : 0.08), .clear, theme.accent.opacity(theme.dark ? 0.12 : 0.06)], startPoint: .topLeading, endPoint: .bottomTrailing)
        if !still { Sparkles(color: theme.dark ? .white : theme.accent) }
      default:
        EmptyView()
      }
    }
    .ignoresSafeArea()
    .allowsHitTesting(false)
  }
}

/// Over everything (lists, bars and the page): Redline's scanlines and the
/// scan band that rolls down the screen every few seconds.
struct SkinOverlay: View {
  let theme: Theme
  @Environment(\.accessibilityReduceMotion) private var still

  var body: some View {
    ZStack {
      if theme.skin == "redline" {
        Scanlines()
        if !still { ScanBand() }
      }
    }
    .ignoresSafeArea()
    .allowsHitTesting(false)
    .accessibilityHidden(true)
  }
}

private struct Scanlines: View {
  var body: some View {
    Canvas { ctx, size in
      var y: CGFloat = 0
      while y < size.height {
        ctx.fill(Path(CGRect(x: 0, y: y, width: size.width, height: 1)), with: .color(.white.opacity(0.03)))
        y += 3
      }
    }
    .blendMode(.screen)
  }
}

private struct ScanBand: View {
  var body: some View {
    TimelineView(.animation) { context in
      GeometryReader { geo in
        // 7 s down the screen, then 5 s of nothing, like the Mac.
        let t = context.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 12)
        let p = min(t / 7, 1)
        let h = geo.size.height * 0.14
        LinearGradient(
          stops: [
            .init(color: .clear, location: 0),
            .init(color: Color(red: 1, green: 0.16, blue: 0.24).opacity(0.06), location: 0.45),
            .init(color: .white.opacity(0.04), location: 0.5),
            .init(color: .clear, location: 1),
          ], startPoint: .top, endPoint: .bottom
        )
        .frame(height: h)
        .offset(y: -h + (geo.size.height + h * 2) * p)
        .opacity(t < 7 ? 1 : 0)
      }
    }
  }
}

private struct Grain: View {
  let opacity: Double
  var body: some View {
    Canvas { ctx, size in
      var rng = SeededRandom(seed: 7)
      let count = Int(size.width * size.height / 90)
      for _ in 0..<count {
        let x = CGFloat(rng.next()) * size.width
        let y = CGFloat(rng.next()) * size.height
        ctx.fill(Path(CGRect(x: x, y: y, width: 1, height: 1)), with: .color(.white.opacity(opacity * (0.4 + rng.next()))))
      }
    }
  }
}

private struct Halftone: View {
  let color: Color
  let step: CGFloat
  let dot: CGFloat
  var body: some View {
    Canvas { ctx, size in
      var y: CGFloat = step / 2
      while y < size.height {
        var x: CGFloat = step / 2
        while x < size.width {
          ctx.fill(Path(ellipseIn: CGRect(x: x - dot, y: y - dot, width: dot * 2, height: dot * 2)), with: .color(color))
          x += step
        }
        y += step
      }
    }
  }
}

/// A few four-pointed sparkles that twinkle in and out.
private struct Sparkles: View {
  let color: Color
  private let points: [(x: Double, y: Double, size: Double, phase: Double)] = {
    var rng = SeededRandom(seed: 42)
    return (0..<11).map { _ in (rng.next(), rng.next(), 7 + rng.next() * 11, rng.next() * 6.28) }
  }()

  var body: some View {
    TimelineView(.animation(minimumInterval: 1 / 30)) { context in
      Canvas { ctx, size in
        let t = context.date.timeIntervalSinceReferenceDate
        for p in points {
          let wave = max(0, sin(t * 0.9 + p.phase))
          guard wave > 0.02 else { continue }
          let s = p.size * (0.5 + wave * 0.5)
          let c = CGPoint(x: p.x * size.width, y: p.y * size.height)
          ctx.opacity = wave * 0.55
          ctx.fill(sparkle(c, s), with: .color(color))
        }
      }
    }
  }

  private func sparkle(_ c: CGPoint, _ r: Double) -> Path {
    let q = r * 0.22
    var p = Path()
    p.move(to: CGPoint(x: c.x, y: c.y - r))
    p.addLine(to: CGPoint(x: c.x + q, y: c.y - q))
    p.addLine(to: CGPoint(x: c.x + r, y: c.y))
    p.addLine(to: CGPoint(x: c.x + q, y: c.y + q))
    p.addLine(to: CGPoint(x: c.x, y: c.y + r))
    p.addLine(to: CGPoint(x: c.x - q, y: c.y + q))
    p.addLine(to: CGPoint(x: c.x - r, y: c.y))
    p.addLine(to: CGPoint(x: c.x - q, y: c.y - q))
    p.closeSubpath()
    return p
  }
}

/// Deterministic noise, so textures don't shimmer when a view redraws.
struct SeededRandom {
  private var state: UInt64
  init(seed: UInt64) { state = seed &* 6_364_136_223_846_793_005 &+ 1 }
  mutating func next() -> Double {
    state = state &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
    return Double((state >> 33) & 0xFFFFFF) / Double(0xFFFFFF)
  }
}

// MARK: - Glitching titles (Redline)

/// Text that, in Redline, tears every few seconds: a red and cyan split and
/// a burst of corrupted characters, then back to normal. Plain text elsewhere.
struct SkinTitle: View {
  @Environment(\.theme) private var theme
  @Environment(\.accessibilityReduceMotion) private var still
  let text: String
  @State private var glitch = false
  @State private var shown = ""

  init(_ text: String) { self.text = text }

  var body: some View {
    let label = theme.title(text)
    ZStack {
      if glitch {
        Text(shown).foregroundStyle(Color(red: 1, green: 0.16, blue: 0.24).opacity(0.9)).offset(x: -2.5)
        Text(shown).foregroundStyle(Color(red: 0.18, green: 0.89, blue: 0.9).opacity(0.8)).offset(x: 2.5)
      }
      Text(glitch ? shown : label)
    }
    .accessibilityLabel(label)
    .task(id: "\(theme.skin)|\(text)|\(still)") {
      guard theme.skin == "redline", !still else { return }
      while !Task.isCancelled {
        try? await Task.sleep(for: .seconds(Double.random(in: 5...11)))
        if Task.isCancelled { return }
        for _ in 0..<4 {
          shown = scramble(label)
          glitch = true
          try? await Task.sleep(for: .milliseconds(55))
        }
        glitch = false
      }
    }
  }

  private func scramble(_ s: String) -> String {
    let noise = Array("!<>-_\\/[]{}=+*^?#█▓▒░")
    return String(s.map { ch in ch == " " || Double.random(in: 0...1) > 0.35 ? ch : noise.randomElement()! })
  }
}

// MARK: - Gloss (Glam)

/// Glam's buttons catch the light: a shine sweeps across every few seconds.
struct GlossShine: ViewModifier {
  @Environment(\.theme) private var theme
  @Environment(\.accessibilityReduceMotion) private var still
  @State private var sweep: CGFloat = -1.2

  func body(content: Content) -> some View {
    content.overlay {
      if theme.skin == "glam" && !still {
        GeometryReader { geo in
          LinearGradient(colors: [.clear, .white.opacity(0.55), .clear], startPoint: .leading, endPoint: .trailing)
            .frame(width: geo.size.width * 0.35)
            .rotationEffect(.degrees(18))
            .offset(x: sweep * geo.size.width)
            .blendMode(.plusLighter)
        }
        .allowsHitTesting(false)
        .task {
          while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(Double.random(in: 5...9)))
            sweep = -1.2
            withAnimation(.easeInOut(duration: 0.9)) { sweep = 3.2 }
          }
        }
      }
    }
  }
}

extension View {
  func glossShine() -> some View { modifier(GlossShine()) }
}

// MARK: - Tab bar

/// The tab bar in the skin's own shape (Paper keeps the system's Liquid Glass
/// bar). It drives the same native TabView; only the bar is drawn here.
struct SkinTabBar: View {
  @EnvironmentObject private var nav: Navigator
  @Environment(\.theme) private var theme
  @Environment(\.accessibilityReduceMotion) private var still
  let dueCount: Int

  private var tabs: [(AppTab, String, Theme.Slot)] {
    [(.today, "Today", .today), (.pages, "Pages", .pages), (.tasks, "Tasks", .tasks)]
  }

  /// While the selector is being dragged: its centre, in the bar's coordinates.
  @State private var dragX: CGFloat?

  var body: some View {
    HStack(spacing: 10) {
      GeometryReader { geo in
        let inner = geo.size.width - 10
        let slot = inner / CGFloat(tabs.count)
        let selected = tabs.firstIndex { $0.0 == nav.tab }
        let hovered = dragX.map { min(max(Int($0 / slot), 0), tabs.count - 1) }
        ZStack(alignment: .leading) {
          // The selector: sits under the current tab, or follows the finger.
          if let x = lensX(selected: selected, slot: slot, inner: inner) {
            lensView
              .frame(width: slot, height: 52)
              .scaleEffect(dragX == nil ? 1 : 1.08)
              .offset(x: x)
          }
          HStack(spacing: 0) {
            ForEach(Array(tabs.enumerated()), id: \.offset) { i, item in
              let tab = item.0
              let title = item.1
              let slotIcon = item.2
              let lit = hovered.map { $0 == i } ?? (nav.tab == tab)
              Button {
                nav.selection.wrappedValue = tab
              } label: {
                VStack(spacing: 3) {
                  Image(systemName: theme.icon(slotIcon))
                    .font(.system(size: 19, weight: theme.skin == "levelup" ? .heavy : .medium))
                    .symbolVariant(lit ? .fill : .none)
                    .overlay(alignment: .topTrailing) {
                      if tab == .tasks && dueCount > 0 {
                        Text("\(dueCount)")
                          .font(.system(size: 11, weight: .bold, design: theme.design))
                          .foregroundStyle(theme.accentText)
                          .padding(.horizontal, 5)
                          .frame(minWidth: 17, minHeight: 17)
                          .background(theme.accent, in: badgeShape)
                          .offset(x: 11, y: -7)
                      }
                    }
                  Text(theme.title(title))
                    .font(.system(size: 10.5, weight: .semibold, design: theme.design))
                    .tracking(theme.skin == "redline" ? 1 : 0)
                }
                .foregroundStyle(lit ? selectedInk : theme.text2)
                .frame(width: slot, height: 52)
                .contentShape(Rectangle())
              }
              .buttonStyle(TabPress())
              .accessibilityLabel(title)
              .accessibilityAddTraits(nav.tab == tab ? .isSelected : [])
            }
          }
        }
        .padding(5)
        .contentShape(Rectangle())
        // Drag the selector across the bar like the system one: it follows
        // the finger, and letting go on a tab selects it.
        .gesture(
          DragGesture(minimumDistance: 6, coordinateSpace: .local)
            .onChanged { g in
              let x = min(max(g.location.x - 5, slot / 2), inner - slot / 2)
              if dragX == nil {
                withAnimation(.spring(duration: 0.25, bounce: 0.2)) { dragX = x }
              } else {
                dragX = x
              }
            }
            .onEnded { g in
              let x = min(max(g.location.x - 5, 0), inner - 1)
              let i = min(max(Int(x / slot), 0), tabs.count - 1)
              withAnimation(still ? .none : .spring(duration: 0.38, bounce: theme.skin == "glam" ? 0.3 : 0.18)) {
                dragX = nil
                nav.selection.wrappedValue = tabs[i].0
              }
            }
        )
        .onChange(of: hovered) { _, now in
          if now != nil { UISelectionFeedbackGenerator().selectionChanged() }
        }
      }
      .frame(height: 62)
      .background { barShape(wide: true) }

      Button {
        nav.selection.wrappedValue = .search
      } label: {
        Image(systemName: "magnifyingglass")
          .font(.system(size: 20, weight: theme.skin == "levelup" ? .heavy : .medium))
          .foregroundStyle(nav.tab == .search ? selectedInk : theme.text)
          .frame(width: 62, height: 62)
          .background {
            ZStack {
              barShape(wide: false)
              if nav.tab == .search { lensView.padding(5) }
            }
          }
          .contentShape(Rectangle())
      }
      .buttonStyle(TabPress())
      .accessibilityLabel("Search")
    }
    .padding(.horizontal, 16)
    .padding(.bottom, 6)
    .animation(still ? .none : .spring(duration: 0.38, bounce: theme.skin == "glam" ? 0.3 : 0.18), value: nav.tab)
    .sensoryFeedback(.selection, trigger: nav.tab)
  }

  /// Where the selector sits: under the dragging finger, else the current tab.
  private func lensX(selected: Int?, slot: CGFloat, inner: CGFloat) -> CGFloat? {
    if let dragX { return dragX - slot / 2 }
    guard let selected else { return nil }
    return CGFloat(selected) * slot
  }

  private var selectedInk: Color {
    switch theme.skin {
    case "levelup": return theme.text
    case "glam": return theme.accentText
    default: return theme.accent
    }
  }

  private var badgeShape: AnyShape {
    theme.skin == "redline" ? AnyShape(Rectangle()) : AnyShape(Capsule())
  }

  /// The highlight behind the selected tab.
  @ViewBuilder private var lensView: some View {
    switch theme.skin {
    case "redline":
      ZStack(alignment: .bottom) {
        Rectangle().fill(theme.accent.opacity(0.16))
        Rectangle().fill(theme.accent).frame(height: 2)
      }
    case "levelup":
      RoundedRectangle(cornerRadius: 7, style: .continuous)
        .fill(theme.active)
        .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).strokeBorder(theme.text, lineWidth: 2))
    case "glam":
      Capsule().fill(LinearGradient(colors: [Color(red: 1, green: 0.37, blue: 0.72), theme.accent], startPoint: .top, endPoint: .bottom))
        .shadow(color: theme.accent.opacity(0.35), radius: 6, y: 3)
        .glossShine()
    default:
      Capsule().fill(theme.accent.opacity(0.15))
    }
  }

  /// The bar itself: cut HUD corners, an inked comic panel, or a glossy pill.
  @ViewBuilder private func barShape(wide: Bool) -> some View {
    switch theme.skin {
    case "redline":
      let shape = CutCorners(cut: wide ? 14 : 10)
      shape.fill(Color.black.opacity(0.72))
        .background(.ultraThinMaterial, in: shape)
        .overlay(shape.stroke(theme.accent.opacity(0.45), lineWidth: 1))
        .environment(\.colorScheme, .dark)
    case "levelup":
      let shape = RoundedRectangle(cornerRadius: wide ? 12 : 31, style: .continuous)
      shape.fill(theme.text).offset(x: 4, y: 4)
        .overlay(shape.fill(theme.dark ? theme.surface : .white))
        .overlay(shape.strokeBorder(theme.text, lineWidth: 2.5))
    case "glam":
      Capsule()
        .fill(LinearGradient(colors: [theme.surface.opacity(0.95), theme.surface.opacity(0.8)], startPoint: .top, endPoint: .bottom))
        .background(.ultraThinMaterial, in: Capsule())
        .overlay(Capsule().strokeBorder(LinearGradient(colors: [.white.opacity(0.9), theme.accent.opacity(0.25)], startPoint: .top, endPoint: .bottom), lineWidth: 1.2))
        .shadow(color: theme.accent.opacity(0.28), radius: 14, y: 6)
    default:
      Capsule().fill(.regularMaterial)
    }
  }
}

/// Feedback on touch-down: a small press, or Level Up's panel pushed into its shadow.
private struct TabPress: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .scaleEffect(configuration.isPressed ? 0.92 : 1)
      .animation(.spring(duration: 0.2, bounce: 0.3), value: configuration.isPressed)
  }
}

/// A rectangle with two opposite corners cut off, like a HUD panel.
struct CutCorners: Shape {
  var cut: CGFloat
  func path(in r: CGRect) -> Path {
    var p = Path()
    p.move(to: CGPoint(x: r.minX, y: r.minY))
    p.addLine(to: CGPoint(x: r.maxX - cut, y: r.minY))
    p.addLine(to: CGPoint(x: r.maxX, y: r.minY + cut))
    p.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
    p.addLine(to: CGPoint(x: r.minX + cut, y: r.maxY))
    p.addLine(to: CGPoint(x: r.minX, y: r.maxY - cut))
    p.closeSubpath()
    return p
  }
}
