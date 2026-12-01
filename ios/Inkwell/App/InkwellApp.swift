import SwiftUI

@main
struct InkwellApp: App {
  @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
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
  case templates
}

/// Navigation for the four tabs; each tab keeps its own stack.
@MainActor
final class Navigator: ObservableObject {
  @Published var tab: AppTab = .today
  @Published var stacks: [AppTab: [Route]] = [:]
  @Published var searchText = ""
  /// The vault switcher (Today's vault button).
  @Published var showVaults = false
  /// Today's jot field should take the keyboard (the "Jot" quick action).
  @Published var focusJot = 0

  /// Runs a home-screen quick action once a vault is open.
  func perform(_ item: UIApplicationShortcutItem) {
    let engine = Engine.shared
    switch item.type {
    case "jot":
      stacks[.today] = []
      tab = .today
      focusJot &+= 1
    case "new":
      Task {
        if let path = try? await engine.call("createNote", ["folder": "", "name": "Untitled"], as: String.self) {
          tab = .today
          stacks[.today] = [.page(path)]
        }
      }
    case "template":
      guard let template = item.userInfo?["path"] as? String else { return }
      Task {
        if let path = try? await engine.call("newFromTemplate", ["template": template, "folder": ""], as: String.self) {
          tab = .today
          stacks[.today] = [.page(path)]
        }
      }
    default:
      break
    }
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
      nav.push(open == "graph" ? .graph : open == "templates" ? .templates : .page(open))
    }
  }
}

/// Where the pager is between tabs, as a fraction (1.5 = halfway from Pages to
/// Tasks). Only the tab bar watches it, so swiping redraws just the bar.
@MainActor
final class PagerProgress: ObservableObject {
  @Published private(set) var value: CGFloat = 0
  /// The last change was a jump (a tab tapped), not a finger dragging pages.
  private(set) var jumped = false

  func set(_ v: CGFloat) {
    guard abs(v - value) > 0.0005 else { return }
    jumped = abs(v - value) > 0.35
    value = v
  }
}

/// The four tabs side by side in a paging scroll view: swipe between them like
/// Instagram. It is UIKit's own paging (1:1 tracking, momentum, rubber-band at
/// the ends), and a tap on the bar switches straight away.
struct MainTabs: View {
  @EnvironmentObject private var nav: Navigator
  @EnvironmentObject private var engine: Engine
  @Environment(\.theme) private var theme
  @StateObject private var progress = PagerProgress()
  @State private var dueCount = 0
  @State private var position: AppTab? = .today

  static let order: [AppTab] = [.today, .pages, .tasks, .search]

  var body: some View {
    GeometryReader { geo in
      ScrollView(.horizontal) {
        HStack(spacing: 0) {
          ForEach(Self.order, id: \.self) { tab in
            NavigationStack(path: nav.stack(tab)) { root(tab).skinTabRoot().routes() }
              .frame(width: geo.size.width)
              .id(tab)
          }
        }
        .scrollTargetLayout()
      }
      .scrollTargetBehavior(.paging)
      .scrollIndicators(.hidden)
      .scrollBounceBehavior(.always, axes: .horizontal)
      .scrollPosition(id: $position)
      // Inside a tab (a folder, a page): no paging, so back-swipe and the editor own the gesture.
      .scrollDisabled(!(nav.stacks[nav.tab] ?? []).isEmpty)
      .onScrollGeometryChange(for: CGFloat.self) { g in
        g.contentOffset.x / max(g.containerSize.width, 1)
      } action: { _, now in
        progress.set(now)
      }
    }
    .overlay(alignment: .bottom) {
      if !onPage {
        SkinTabBar(dueCount: dueCount, progress: progress)
          .transition(.move(edge: .bottom).combined(with: .opacity))
      }
    }
    .ignoresSafeArea(.keyboard, edges: .bottom)
    .animation(.smooth(duration: 0.3), value: onPage)
    // Swiped to another tab: the navigator follows.
    .onChange(of: position) { _, now in
      if let now, now != nav.tab {
        UISelectionFeedbackGenerator().selectionChanged()
        nav.tab = now
      }
    }
    // A tab chosen on the bar (or by code): jump there, like a tab bar does.
    .onChange(of: nav.tab) { _, now in
      if position != now {
        var t = Transaction()
        t.disablesAnimations = true
        withTransaction(t) { position = now }
      }
    }
    .onAppear { position = nav.tab }
    .task(id: engine.revision) {
      dueCount = (try? await engine.call("dueCount", as: Int.self)) ?? 0
      if let info = try? await engine.call("templatesInfo", as: TemplatesInfo.self) { QuickActions.update(templates: info.templates) }
    }
    // Quick actions from the app icon run once the tabs are on screen.
    .onAppear {
      let navigator = nav
      QuickActions.handler = { [weak navigator] item in navigator?.perform(item) }
    }
    .onDisappear { QuickActions.handler = nil }
  }

  @ViewBuilder private func root(_ tab: AppTab) -> some View {
    switch tab {
    case .today: TodayView()
    case .pages: FolderView(path: "")
    case .tasks: TasksView()
    case .search: SearchView()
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
  func body(content: Content) -> some View {
    content.safeAreaInset(edge: .bottom, spacing: 0) { Color.clear.frame(height: 74) }
  }
}

extension View {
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
      case .templates: TemplatesScreen().skinTabRoot()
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
