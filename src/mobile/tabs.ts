// The phone's tab bar: Today, Pages, Tasks and Search, each with its own
// navigation stack (like every iPhone app). The live stack is the vault
// store's history; switching tabs swaps stacks in and out.
import { create } from "zustand";
import { setDesktopTabs } from "../lib/vault/tabs";
import { useVault, type View } from "../lib/vault/store";

export type TabId = "today" | "pages" | "tasks" | "search";
type Stack = { history: View[]; historyIndex: number };

const ROOT: Record<TabId, View> = {
  today: { kind: "home" },
  pages: { kind: "folder", path: "" },
  tasks: { kind: "tasks" },
  search: { kind: "search" },
};

export const useMobileTabs = create<{ tab: TabId; stacks: Partial<Record<TabId, Stack>> }>(() => ({ tab: "today", stacks: {} }));

const fresh = (t: TabId): Stack => ({ history: [ROOT[t]], historyIndex: 0 });

/** Switches tab; tapping the current tab again goes back to its top level (iOS). */
export function selectTab(t: TabId) {
  const { tab, stacks } = useMobileTabs.getState();
  const v = useVault.getState();
  if (t === tab) {
    if (v.historyIndex > 0) popToRoot();
    else document.querySelector<HTMLElement>('.m-layer[data-top="true"] .m-scroll')?.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  const saved = { ...stacks, [tab]: { history: v.history.slice(0, v.historyIndex + 1), historyIndex: v.historyIndex } };
  const next = saved[t] ?? fresh(t);
  useMobileTabs.setState({ tab: t, stacks: saved });
  useVault.setState({ history: next.history, historyIndex: next.historyIndex, view: next.history[next.historyIndex] });
}

export function popToRoot() {
  const v = useVault.getState();
  useVault.setState({ history: [v.history[0]], historyIndex: 0, view: v.history[0] });
}

/** Start a vault on the Today tab. */
export function resetTabs() {
  useMobileTabs.setState({ tab: "today", stacks: {} });
  const s = fresh("today");
  useVault.setState({ history: s.history, historyIndex: 0, view: s.history[0] });
}

export function enablePhoneTabs(on: boolean) {
  setDesktopTabs(!on);
}
