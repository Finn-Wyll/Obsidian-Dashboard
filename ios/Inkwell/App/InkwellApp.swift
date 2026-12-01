import SwiftUI

@main
struct InkwellApp: App {
  @StateObject private var engine = Engine.shared
  @StateObject private var library = VaultLibrary.shared
  @StateObject private var nav = Navigator()
  @Environment(\.scenePhase) private var phase

  var body: some Scene {
    WindowGroup {
      RootView()
        .environmentObject(engine)
        .environmentObject(library)
        .environmentObject(nav)
        .themed(Theme(settings: engine.settings))
        .preferredColorScheme(engine.settings?.forced != nil || engine.settings?.scheme != "system" ? engine.settings?.colorScheme : nil)
        .onChange(of: phase) { _, now in
          // iOS gives no file watcher for other apps' folders: re-read on return.
          if now == .active, library.current != nil { Task { await engine.run("rescan") } }
        }
        .onChange(of: engine.settings?.skin) { _, _ in applyAppIcon(for: Theme(settings: engine.settings)) }
    }
  }
}

enum AppTab: Hashable {
  case today, pages, tasks, search
}

enum Route: Hashable {
  case folder(String)
  case page(String)
  case graph
}

/// Navigation for the four tabs; each tab keeps its own stack.
@MainActor
final class Navigator: ObservableObject {
  @Published var tab: AppTab = .today
  @Published var stacks: [AppTab: [Route]] = [:]
  @Published var searchText = ""
  /// The vault switcher (Today's vault button).
  @Published var showVaults = false
  /// Something that scrolls sideways (Today's recent pages) is being dragged:
  /// a sideways swipe there scrolls it instead of switching tabs.
  var swipeBlockedUntil = Date.distantPast

  private static let order: [AppTab] = [.today, .pages, .tasks, .search]

  /// Swipe left or right on a screen: the next or previous tab.
  func swipeTab(_ step: Int) {
    guard let i = Self.order.firstIndex(of: tab) else { return }
    let j = i + step
    guard Self.order.indices.contains(j) else { return }
    UISelectionFeedbackGenerator().selectionChanged()
    tab = Self.order[j]
  }

  init() {
    Engine.shared.onOpen = { [weak self] path in self?.push(.page(path)) }
    Engine.shared.onSearch = { [weak self] q in
      self?.searchText = q
      self?.tab = .search
    }
    Engine.shared.onMoved = { from, to in
      WebSlotController.noteMoved(from: from, to: to)
      NotificationCenter.default.post(name: .pageMoved, object: nil, userInfo: ["from": from, "to": to])
    }
  }

  func push(_ route: Route) {
    stacks[tab, default: []].append(route)
  }

  func stack(_ tab: AppTab) -> Binding<[Route]> {
    Binding(get: { self.stacks[tab] ?? [] }, set: { self.stacks[tab] = $0 })
  }

  /// Tapping the selected tab again goes back to its first screen.
  var selection: Binding<AppTab> {
    Binding(
      get: { self.tab },
      set: { new in
        if new == self.tab { self.stacks[new] = [] }
        self.tab = new
      })
  }

  func reset() {
    stacks = [:]
    tab = .today
    searchText = ""
  }
}

extension Notification.Name {
  static let pageMoved = Notification.Name("InkwellPageMoved")
}

struct RootView: View {
  @EnvironmentObject private var engine: Engine
  @EnvironmentObject private var library: VaultLibrary
  @EnvironmentObject private var nav: Navigator
  @State private var tried = false

  var body: some View {
    ZStack {
      if library.current != nil && !library.loading {
        MainTabs()
          .transition(.opacity)
      } else if library.current != nil || !tried {
        // Opening the last vault: a calm, empty screen rather than a spinner flash.
        Color(uiColor: .systemBackground).ignoresSafeArea()
          .overlay { if library.loading { ProgressView().controlSize(.large) } }
      } else {
        VaultsView()
          .transition(.opacity)
      }
    }
    .animation(.smooth(duration: 0.25), value: library.current)
    .animation(.smooth(duration: 0.25), value: library.loading)
    .overlay { SkinOverlay(theme: Theme(settings: engine.settings)) }
    .overlay(alignment: .bottom) { ToastOverlay() }
    .task {
      if let last = library.lastVault { await library.open(last) }
      tried = true
      openFromLaunchArguments()
    }
    .onChange(of: library.current) { _, _ in nav.reset() }
  }
}

extension RootView {
  /// For screenshots and testing: `-InkwellTab pages|tasks|search` and
  /// `-InkwellOpen <page path>` (or `graph`) choose where the app starts.
  fileprivate func openFromLaunchArguments() {
    let defaults = UserDefaults.standard
    switch defaults.string(forKey: "InkwellTab") {
    case "pages": nav.tab = .pages
    case "tasks": nav.tab = .tasks
    case "search": nav.tab = .search
    default: break
    }
    if let skin = defaults.string(forKey: "InkwellSkin") {
      Task { engine.settings = try? await engine.call("setSkin", ["id": skin], as: EngineSettings.self) }
    }
    if defaults.bool(forKey: "InkwellVaults") { nav.showVaults = true }
    if let open = defaults.string(forKey: "InkwellOpen") {
      nav.push(open == "graph" ? .graph : .page(open))
    }
  }
}

struct MainTabs: View {
  @EnvironmentObject private var nav: Navigator
  @EnvironmentObject private var engine: Engine
  @Environment(\.theme) private var theme
  @State private var dueCount = 0

  var body: some View {
    TabView(selection: nav.selection) {
      Tab(theme.title("Today"), systemImage: theme.icon(.today), value: AppTab.today) {
        NavigationStack(path: nav.stack(.today)) {
          TodayView().skinTabRoot().tabSwipe().routes()
        }
      }
      Tab(theme.title("Pages"), systemImage: theme.icon(.pages), value: AppTab.pages) {
        NavigationStack(path: nav.stack(.pages)) {
          FolderView(path: "").skinTabRoot().tabSwipe(edgesOnly: true).routes()
        }
      }
      Tab(theme.title("Tasks"), systemImage: theme.icon(.tasks), value: AppTab.tasks) {
        NavigationStack(path: nav.stack(.tasks)) {
          TasksView().skinTabRoot().tabSwipe().routes()
        }
      }
      .badge(dueCount)
      Tab(value: AppTab.search, role: .search) {
        NavigationStack(path: nav.stack(.search)) {
          SearchView().skinTabRoot().tabSwipe().routes()
        }
      }
    }
    .overlay(alignment: .bottom) {
      if theme.styled && !onPage {
        SkinTabBar(dueCount: dueCount)
          .transition(.move(edge: .bottom).combined(with: .opacity))
      }
    }
    .ignoresSafeArea(.keyboard, edges: .bottom)
    .animation(.smooth(duration: 0.3), value: onPage)
    .task(id: engine.revision) {
      dueCount = (try? await engine.call("dueCount", as: Int.self)) ?? 0
    }
  }

  /// A page or the graph is showing: no tab bar there.
  private var onPage: Bool {
    switch nav.stacks[nav.tab]?.last {
    case .page, .graph: return true
    default: return false
    }
  }
}

private struct SkinTabRoot: ViewModifier {
  @Environment(\.theme) private var theme
  func body(content: Content) -> some View {
    content
      .toolbar(theme.styled ? .hidden : .automatic, for: .tabBar)
      .safeAreaInset(edge: .bottom, spacing: 0) {
        if theme.styled { Color.clear.frame(height: 74) }
      }
  }
}

/// Swipe sideways on a tab's first screen to move to the next or previous tab.
/// Where rows have their own swipe actions (Pages), the swipe starts at an edge.
private struct TabSwipe: ViewModifier {
  @EnvironmentObject private var nav: Navigator
  let edgesOnly: Bool
  @State private var width: CGFloat = 400

  func body(content: Content) -> some View {
    content
      .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
      .simultaneousGesture(
        DragGesture(minimumDistance: 24)
          .onEnded { g in
            let dx = g.translation.width
            let dy = g.translation.height
            let flick = g.predictedEndTranslation.width
            guard abs(dx) > abs(dy) * 2, abs(dx) > 70 || abs(flick) > 180, Date() > nav.swipeBlockedUntil else { return }
            if edgesOnly {
              let x = g.startLocation.x
              guard x < 36 || x > width - 36 else { return }
            }
            nav.swipeTab(dx < 0 ? 1 : -1)
          }
      )
  }
}

extension View {
  func tabSwipe(edgesOnly: Bool = false) -> some View { modifier(TabSwipe(edgesOnly: edgesOnly)) }

  /// A tab's screen: with a skin, the skin's own tab bar replaces the system one.
  func skinTabRoot() -> some View { modifier(SkinTabRoot()) }
}

extension View {
  /// The screens any tab can push.
  func routes() -> some View {
    navigationDestination(for: Route.self) { route in
      switch route {
      case .folder(let path): FolderView(path: path).skinTabRoot()
      case .page(let path): PageView(path: path)
      case .graph: GraphScreen()
      }
    }
  }
}

// MARK: - Toasts

struct ToastOverlay: View {
  @EnvironmentObject private var engine: Engine

  var body: some View {
    ZStack {
      if let toast = engine.toast {
        HStack(spacing: 12) {
          if toast.tone == "error" {
            Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(.orange)
          }
          Text(toast.message)
            .font(.subheadline.weight(.medium))
            .lineLimit(3)
          if let action = toast.action {
            Button(action) {
              engine.toastAction(toast.id)
              engine.toast = nil
            }
            .font(.subheadline.weight(.semibold))
          }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 12)
        .glassCapsule()
        .padding(.horizontal, 20)
        .padding(.bottom, 64)
        .transition(.move(edge: .bottom).combined(with: .opacity))
        .id(toast.id)
        .task(id: toast.id) {
          try? await Task.sleep(for: .seconds(toast.action == nil ? 2.6 : 4.5))
          if engine.toast?.id == toast.id { engine.toast = nil }
        }
        .onTapGesture { engine.toast = nil }
      }
    }
    .animation(.spring(duration: 0.35, bounce: 0.15), value: engine.toast)
  }
}

extension View {
  /// Liquid Glass where the OS has it, a regular material before that.
  @ViewBuilder
  func glassCapsule() -> some View {
    #if compiler(>=6.2)
      if #available(iOS 26.0, *) {
        self.glassEffect(.regular, in: .capsule)
      } else {
        self.background(.regularMaterial, in: Capsule())
      }
    #else
      self.background(.regularMaterial, in: Capsule())
    #endif
  }
}
