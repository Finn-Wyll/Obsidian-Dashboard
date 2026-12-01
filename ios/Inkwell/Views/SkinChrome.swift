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

/// The tab bar, in the skin's own shape (Paper: Liquid Glass). The selector
/// is one continuous piece: it slides with the pages as you swipe, and you
/// can grab it and drag it along the bar like the system one; it swells and
/// stretches while it moves and springs into place on release.
struct SkinTabBar: View {
  @EnvironmentObject private var nav: Navigator
  @Environment(\.theme) private var theme
  @Environment(\.accessibilityReduceMotion) private var still
  let dueCount: Int
  @ObservedObject var progress: PagerProgress

  /// While a finger is on the bar: the selector's centre, and how fast it moves.
  @State private var dragX: CGFloat?
  @State private var dragSpeed: CGFloat = 0
  @State private var pressedSearch = false

  private let tabs: [(tab: AppTab, title: String, icon: Theme.Slot)] = [
    (.today, "Today", .today), (.pages, "Pages", .pages), (.tasks, "Tasks", .tasks),
  ]
  private let height: CGFloat = 62
  private let inset: CGFloat = 5

  var body: some View {
    HStack(spacing: 10) {
      GeometryReader { geo in
        let slot = (geo.size.width - inset * 2) / CGFloat(tabs.count)
        let p = progress.value
        // Where the selector is: under the finger, else wherever the pages are.
        let centre = dragX ?? (inset + slot * (min(max(p, 0), CGFloat(tabs.count - 1)) + 0.5))
        let lit = litIndex(centre: centre, slot: slot)
        // Paging towards Search hands the selector over to the round button.
        let fade = dragX == nil ? min(max(p - CGFloat(tabs.count - 1), 0), 1) : 0
        let travel = dragX == nil ? sin(.pi * (p - p.rounded(.down))) : min(abs(dragSpeed) / 2400, 1)

        ZStack(alignment: .topLeading) {
          barShape(wide: true)
          lensView(pressed: dragX != nil)
            .frame(width: slot, height: height - inset * 2)
            // Liquid: it stretches along the way it's moving and swells under a finger.
            .scaleEffect(x: 1 + travel * 0.22 + (dragX != nil ? 0.1 : 0), y: 1 - travel * 0.06 + (dragX != nil ? 0.1 : 0))
            .offset(x: centre - slot / 2, y: inset)
            .opacity(1 - fade)
          HStack(spacing: 0) {
            ForEach(Array(tabs.enumerated()), id: \.offset) { i, item in
              label(item.title, icon: item.icon, lit: lit == i && fade < 0.5, badge: item.tab == .tasks ? dueCount : 0)
                .frame(width: slot, height: height)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(item.title)
                .accessibilityAddTraits(nav.tab == item.tab ? [.isButton, .isSelected] : .isButton)
                .accessibilityAction { nav.selection.wrappedValue = item.tab }
            }
          }
          .padding(.horizontal, inset)
        }
        .contentShape(Rectangle())
        // One gesture for taps and drags: the selector comes to the finger on
        // touch-down, follows it 1:1, and selects whatever it's let go over.
        .gesture(
          DragGesture(minimumDistance: 0)
            .onChanged { g in
              let x = rubberClamp(g.location.x, lo: inset + slot / 2, hi: geo.size.width - inset - slot / 2)
              if dragX == nil {
                withAnimation(still ? nil : .spring(response: 0.28, dampingFraction: 0.78)) { dragX = x }
              } else {
                dragX = x
              }
              dragSpeed = g.velocity.width
            }
            .onEnded { g in
              let x = min(max(g.location.x, inset), geo.size.width - inset - 1)
              let i = min(max(Int((x - inset) / slot), 0), tabs.count - 1)
              withAnimation(still ? nil : .spring(response: 0.38, dampingFraction: 0.72)) {
                dragX = nil
                dragSpeed = 0
                nav.selection.wrappedValue = tabs[i].tab
              }
            }
        )
        .onChange(of: lit) { _, _ in
          if dragX != nil { UISelectionFeedbackGenerator().selectionChanged() }
        }
      }
      .frame(height: height)

      // Search sits apart, as on iOS.
      let searchOn = dragX == nil ? min(max(progress.value - CGFloat(tabs.count - 1), 0), 1) : 0
      ZStack {
        barShape(wide: false)
        lensView(pressed: pressedSearch)
          .padding(inset)
          .opacity(searchOn)
          .scaleEffect(pressedSearch ? 1.1 : 1)
        Image(systemName: "magnifyingglass")
          .font(.system(size: 20, weight: theme.skin == "levelup" ? .heavy : .medium))
          .foregroundStyle(searchOn > 0.5 ? selectedInk : theme.text)
      }
      .frame(width: height, height: height)
      .contentShape(Rectangle())
      .gesture(
        DragGesture(minimumDistance: 0)
          .onChanged { _ in if !pressedSearch { withAnimation(.spring(response: 0.25, dampingFraction: 0.7)) { pressedSearch = true } } }
          .onEnded { _ in
            withAnimation(.spring(response: 0.35, dampingFraction: 0.75)) {
              pressedSearch = false
              nav.selection.wrappedValue = .search
            }
          }
      )
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("Search")
      .accessibilityAddTraits(.isButton)
      .accessibilityAction { nav.selection.wrappedValue = .search }
    }
    .padding(.horizontal, 16)
    .padding(.bottom, 6)
    // A tapped tab makes the pages jump: the selector springs there instead.
    .animation(progress.jumped && !still ? .spring(response: 0.38, dampingFraction: 0.74) : nil, value: progress.value)
  }

  private func litIndex(centre: CGFloat, slot: CGFloat) -> Int {
    min(max(Int((centre - inset) / slot), 0), tabs.count - 1)
  }

  /// Past the ends of the bar the selector resists instead of stopping dead.
  private func rubberClamp(_ x: CGFloat, lo: CGFloat, hi: CGFloat) -> CGFloat {
    func band(_ over: CGFloat) -> CGFloat { (over * 60 * 0.55) / (60 + 0.55 * abs(over)) }
    if x < lo { return lo - band(lo - x) }
    if x > hi { return hi + band(x - hi) }
    return x
  }

  private func label(_ title: String, icon: Theme.Slot, lit: Bool, badge: Int) -> some View {
    VStack(spacing: 3) {
      Image(systemName: theme.icon(icon))
        .font(.system(size: 19, weight: theme.skin == "levelup" ? .heavy : .medium))
        .symbolVariant(lit ? .fill : .none)
        .overlay(alignment: .topTrailing) {
          if badge > 0 {
            Text("\(badge)")
              .font(.system(size: 11, weight: .bold, design: theme.design))
              .foregroundStyle(.white)
              .padding(.horizontal, 5)
              .frame(minWidth: 17, minHeight: 17)
              .background(theme.styled ? theme.accent : .red, in: badgeShape)
              .offset(x: 11, y: -7)
          }
        }
      Text(theme.title(title))
        .font(.system(size: 10.5, weight: .semibold, design: theme.design))
        .tracking(theme.skin == "redline" ? 1 : 0)
    }
    .foregroundStyle(lit ? selectedInk : (theme.styled ? theme.text2 : Color.primary))
    .animation(.easeOut(duration: 0.12), value: lit)
  }

  private var selectedInk: Color {
    switch theme.skin {
    case "levelup": return theme.text
    case "glam": return theme.accentText
    case "redline": return theme.accent
    default: return theme.accent
    }
  }

  private var badgeShape: AnyShape {
    theme.skin == "redline" ? AnyShape(Rectangle()) : AnyShape(Capsule())
  }

  /// The selector.
  @ViewBuilder private func lensView(pressed: Bool) -> some View {
    switch theme.skin {
    case "redline":
      ZStack(alignment: .bottom) {
        Rectangle().fill(theme.accent.opacity(pressed ? 0.24 : 0.16))
        Rectangle().fill(theme.accent).frame(height: 2)
      }
    case "levelup":
      RoundedRectangle(cornerRadius: 7, style: .continuous)
        .fill(theme.active)
        .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).strokeBorder(theme.text, lineWidth: 2))
        .shadow(color: theme.text, radius: 0, x: pressed ? 3 : 0, y: pressed ? 3 : 0)
    case "glam":
      Capsule().fill(LinearGradient(colors: [Color(red: 1, green: 0.37, blue: 0.72), theme.accent], startPoint: .top, endPoint: .bottom))
        .shadow(color: theme.accent.opacity(0.35), radius: 6, y: 3)
        .glossShine()
    default:
      // Paper: a quiet pill, and a clear glass bubble while it's held.
      #if compiler(>=6.2)
        if #available(iOS 26.0, *), pressed {
          Capsule().fill(.clear).glassEffect(.clear.interactive(), in: .capsule)
        } else {
          Capsule().fill(Color.primary.opacity(pressed ? 0.12 : 0.08))
        }
      #else
        Capsule().fill(Color.primary.opacity(pressed ? 0.12 : 0.08))
      #endif
    }
  }

  /// The bar itself: cut HUD corners, an inked comic panel, a glossy pill, or glass.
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
      #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
          Capsule().fill(.clear).glassEffect(.regular, in: .capsule)
        } else {
          Capsule().fill(.regularMaterial).shadow(color: .black.opacity(0.12), radius: 16, y: 6)
        }
      #else
        Capsule().fill(.regularMaterial).shadow(color: .black.opacity(0.12), radius: 16, y: 6)
      #endif
    }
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
