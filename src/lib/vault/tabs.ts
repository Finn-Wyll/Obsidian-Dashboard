// Tabs and split view (desktop).
//
// The vault store keeps one live navigation state (view, history, historyIndex)
// which is always the active tab of the active pane; everything that already
// reads `view` keeps working. Other tabs keep their own history here, and
// switching tab or pane swaps states in and out.
import { create } from "zustand";
import { moveListeners, setOpener, useVault, withId, type OpenMode, type View } from "./store";

export type TabState = { id: number; history: View[]; historyIndex: number };
export type Pane = { tabs: TabState[]; active: number };

type TabsState = {
  panes: Pane[];
  activePane: number;
  /** Width of the left pane in a split, 0..1. */
  ratio: number;
  closed: TabState[];
};

let tabId = 1;
const HOME: View = { kind: "home" };

export const useTabs = create<TabsState>(() => ({
  panes: [{ tabs: [{ id: tabId++, history: [HOME], historyIndex: 0 }], active: 1 }],
  activePane: 0,
  ratio: 0.5,
  closed: [],
}));

const viewOf = (t: TabState) => t.history[t.historyIndex] ?? HOME;

/** Panes with the live state written into the active tab. */
function captured(): Pane[] {
  const { panes, activePane } = useTabs.getState();
  const v = useVault.getState();
  return panes.map((p, i) =>
    i !== activePane
      ? p
      : { ...p, tabs: p.tabs.map((t) => (t.id === p.active ? { ...t, history: v.history, historyIndex: v.historyIndex } : t)) },
  );
}

function load(t: TabState) {
  useVault.setState({ history: t.history, historyIndex: t.historyIndex, view: viewOf(t) });
}

function commit(panes: Pane[], activePane: number, extra: Partial<TabsState> = {}) {
  useTabs.setState({ panes, activePane, ...extra });
  const pane = panes[activePane];
  const tab = pane.tabs.find((t) => t.id === pane.active) ?? pane.tabs[0];
  load(tab);
}

/** The view a pane shows (live for the active pane). */
export function paneView(i: number): View {
  const { panes, activePane } = useTabs.getState();
  if (i === activePane) return useVault.getState().view;
  const p = panes[i];
  const t = p?.tabs.find((x) => x.id === p.active);
  return t ? viewOf(t) : HOME;
}

export function tabTitle(v: View): string {
  switch (v.kind) {
    case "note":
      return v.path.split("/").pop()!.replace(/\.(md|base|canvas)$/i, "");
    case "folder":
      return v.path.split("/").pop() || "Folder";
    case "graph":
      return "Graph";
    case "tasks":
      return "Tasks";
    case "templates":
      return "Templates";
    case "search":
      return "Search";
    default:
      return useVault.getState().vault?.name ?? "Home";
  }
}

export function activateTab(pane: number, id: number) {
  const panes = captured();
  if (!panes[pane]?.tabs.some((t) => t.id === id)) return;
  panes[pane] = { ...panes[pane], active: id };
  commit(panes, pane);
}

export function activatePane(pane: number) {
  const { activePane, panes } = useTabs.getState();
  if (pane === activePane || !panes[pane]) return;
  commit(captured(), pane);
}

/** New tab in a pane, after the active one. */
export function newTab(view: View = HOME, opts: { pane?: number; background?: boolean } = {}) {
  const panes = captured();
  const pane = opts.pane ?? useTabs.getState().activePane;
  const p = panes[pane];
  const tab: TabState = { id: tabId++, history: [withId(view)], historyIndex: 0 };
  const at = p.tabs.findIndex((t) => t.id === p.active) + 1;
  const tabs = [...p.tabs.slice(0, at), tab, ...p.tabs.slice(at)];
  panes[pane] = { tabs, active: opts.background ? p.active : tab.id };
  if (opts.background && pane === useTabs.getState().activePane) useTabs.setState({ panes });
  else commit(panes, opts.background ? useTabs.getState().activePane : pane);
}

export function closeTab(pane: number, id: number) {
  let panes = captured();
  let activePane = useTabs.getState().activePane;
  const p = panes[pane];
  const i = p.tabs.findIndex((t) => t.id === id);
  if (i < 0) return;
  const closed = [p.tabs[i], ...useTabs.getState().closed].slice(0, 20);
  const tabs = p.tabs.filter((t) => t.id !== id);
  if (!tabs.length) {
    if (panes.length > 1) {
      // Closing a pane's last tab closes the pane.
      panes = panes.filter((_, j) => j !== pane);
      activePane = 0;
      return commit(panes, activePane, { closed });
    }
    tabs.push({ id: tabId++, history: [HOME], historyIndex: 0 });
  }
  const active = p.active === id ? tabs[Math.min(i, tabs.length - 1)].id : p.active;
  panes[pane] = { tabs, active };
  commit(panes, pane === activePane || p.active === id ? pane : activePane, { closed });
}

export function closeActiveTab() {
  const { panes, activePane } = useTabs.getState();
  closeTab(activePane, panes[activePane].active);
}

export function reopenClosedTab() {
  const [last, ...rest] = useTabs.getState().closed;
  if (!last) return;
  useTabs.setState({ closed: rest });
  const v = viewOf(last);
  if (v.kind === "note" && !useVault.getState().files.some((f) => f.path === v.path)) return reopenClosedTab();
  newTab(v);
  // Bring its back/forward history along.
  useVault.setState({ history: last.history, historyIndex: last.historyIndex, view: v });
}

export function cycleTab(step: number) {
  const { panes, activePane } = useTabs.getState();
  const p = panes[activePane];
  const i = p.tabs.findIndex((t) => t.id === p.active);
  activateTab(activePane, p.tabs[(i + step + p.tabs.length) % p.tabs.length].id);
}

export function selectTabNumber(n: number) {
  const { panes, activePane } = useTabs.getState();
  const tabs = panes[activePane].tabs;
  const t = n === 9 ? tabs[tabs.length - 1] : tabs[n - 1];
  if (t) activateTab(activePane, t.id);
}

/** Opens a split, showing `view` (or the current page) on the right. */
export function openSplit(view?: View) {
  const panes = captured();
  const cur = useVault.getState().view;
  // The same page on both sides gets its own editor (a fresh view id).
  const v = withId(view ?? (cur.kind === "note" ? { kind: "note", path: cur.path } : cur));
  if (panes.length > 1) {
    // Already split: open it in the other pane.
    const other = useTabs.getState().activePane === 0 ? 1 : 0;
    commit(panes, useTabs.getState().activePane);
    activatePane(other);
    return useVault.getState().navigate(v);
  }
  const tab: TabState = { id: tabId++, history: [v], historyIndex: 0 };
  commit([...panes, { tabs: [tab], active: tab.id }], 1);
}

export function toggleSplit() {
  const { panes } = useTabs.getState();
  if (panes.length > 1) closePane(1);
  else openSplit();
}

/** Closes a pane; its tabs join the other pane so nothing is lost. */
export function closePane(pane: number) {
  const panes = captured();
  if (panes.length < 2) return;
  const keep = pane === 0 ? 1 : 0;
  const merged: Pane = { tabs: [...panes[keep].tabs, ...panes[pane].tabs], active: panes[keep].active };
  commit([merged], 0);
}

/** Moves a tab (drag and drop), within a pane or to the other one. */
export function moveTab(fromPane: number, id: number, toPane: number, index: number) {
  let panes = captured();
  const tab = panes[fromPane]?.tabs.find((t) => t.id === id);
  if (!tab) return;
  const from = panes[fromPane].tabs.indexOf(tab);
  if (fromPane === toPane && from < index) index--;
  panes[fromPane] = { ...panes[fromPane], tabs: panes[fromPane].tabs.filter((t) => t.id !== id) };
  if (toPane >= panes.length) panes.push({ tabs: [], active: id });
  const dest = [...panes[toPane].tabs];
  dest.splice(Math.max(0, Math.min(index, dest.length)), 0, tab);
  panes[toPane] = { tabs: dest, active: id };
  if (!panes[fromPane].tabs.length) {
    panes = panes.filter((_, j) => j !== fromPane);
    toPane = Math.min(toPane, panes.length - 1);
    if (fromPane < toPane) toPane--;
    toPane = Math.max(0, toPane);
  } else if (panes[fromPane].active === id) {
    panes[fromPane] = { ...panes[fromPane], active: panes[fromPane].tabs[0].id };
  }
  commit(panes, Math.min(toPane, panes.length - 1));
}

export function setRatio(r: number) {
  useTabs.setState({ ratio: Math.max(0.2, Math.min(0.8, r)) });
}

// ⌘-click and "Open to the side" route through here.
setOpener((view, mode: OpenMode) => {
  if (!enabled) return useVault.getState().navigate(view);
  if (mode === "side") openSplit(view);
  else newTab(view);
});

// ---------------------------------------------------------------- persistence

const key = (vault: string) => `inkwell.tabs:${vault}`;
type Saved = { panes: { tabs: { history: View[]; historyIndex: number }[]; active: number }[]; activePane: number; ratio: number };

function restore(vaultPath: string) {
  let saved: Saved | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(key(vaultPath)) ?? "null");
  } catch {
    saved = null;
  }
  const files = new Set(useVault.getState().files.map((f) => f.path));
  const ok = (v: View) => !("path" in v) || files.has(v.path);
  const panes: Pane[] = [];
  for (const p of saved?.panes ?? []) {
    const tabs = p.tabs
      .map((t) => {
        const history = t.history.filter(ok).map((v) => withId({ ...v, ...(v.kind === "note" ? { id: undefined } : {}) } as View));
        return history.length ? { id: tabId++, history, historyIndex: Math.min(t.historyIndex, history.length - 1) } : null;
      })
      .filter((t): t is TabState => !!t);
    if (tabs.length) panes.push({ tabs, active: tabs[Math.min(p.active, tabs.length - 1)].id });
  }
  if (!panes.length) {
    const v = useVault.getState();
    panes.push({ tabs: [{ id: tabId++, history: v.history, historyIndex: v.historyIndex }], active: tabId - 1 });
  }
  commit(panes, Math.min(saved?.activePane ?? 0, panes.length - 1), { ratio: saved?.ratio ?? 0.5, closed: [] });
}

let saveTimer = 0;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const v = useVault.getState().vault;
    if (!v) return;
    const panes = captured();
    const data: Saved = {
      panes: panes.map((p) => ({ tabs: p.tabs.map((t) => ({ history: t.history.slice(-20), historyIndex: Math.min(t.historyIndex, 19) })), active: p.tabs.findIndex((t) => t.id === p.active) })),
      activePane: useTabs.getState().activePane,
      ratio: useTabs.getState().ratio,
    };
    // history.slice(-20) may cut the start; keep the index pointing at the same view.
    data.panes.forEach((p, i) =>
      p.tabs.forEach((t, j) => {
        const full = panes[i].tabs[j];
        t.historyIndex = Math.max(0, full.historyIndex - Math.max(0, full.history.length - 20));
      }),
    );
    try {
      localStorage.setItem(key(v.path), JSON.stringify(data));
    } catch {
      /* private mode */
    }
  }, 400);
}

/** The phone has its own tab bar (src/mobile/tabs.ts); desktop tabs stay out of its way. */
let enabled = true;
export function setDesktopTabs(on: boolean) {
  enabled = on;
}

useVault.subscribe((s, prev) => {
  if (!enabled) return;
  if (s.vault !== prev.vault) {
    if (s.vault) restore(s.vault.path);
    else useTabs.setState({ panes: [{ tabs: [{ id: tabId++, history: [HOME], historyIndex: 0 }], active: tabId - 1 }], activePane: 0, closed: [] });
    return;
  }
  if (s.history !== prev.history || s.historyIndex !== prev.historyIndex) persist();
});
useTabs.subscribe(() => enabled && persist());

// Tabs that aren't active follow moves and renames too.
moveListeners.add((moved) => {
  const { panes, activePane } = useTabs.getState();
  const remap = (v: View): View => ("path" in v ? ({ ...v, path: moved(v.path) } as View) : v);
  useTabs.setState({
    panes: panes.map((p, i) => ({
      ...p,
      tabs: p.tabs.map((t) => (i === activePane && t.id === p.active ? t : { ...t, history: t.history.map(remap) })),
    })),
  });
});

/** Opens a view from a click: ⌘ for a new tab (middle-click: in the background), ⌘⌥ to the side. */
export function openFromEvent(view: View, e: { metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean; button?: number }) {
  if (e.button === 1 || e.metaKey || e.ctrlKey) {
    if (e.altKey) openSplit(withId(view));
    else newTab(view, { background: e.button === 1 });
  } else useVault.getState().navigate(view);
}
