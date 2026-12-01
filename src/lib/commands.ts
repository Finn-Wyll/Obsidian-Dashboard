// App commands, shared by keyboard shortcuts and the Mac menu bar.
import { create } from "zustand";
import { openFind } from "../components/FindBar";
import { printPage } from "../components/ExportMenu";
import { toggleFocus } from "../components/PageStats";
import { currentFolder } from "./prefs";
import { openDailyNote } from "./vault/daily";
import { openTemplatePicker } from "../components/TemplatePicker";
import { useVault } from "./vault/store";
import { closeActiveTab, cycleTab, newTab, reopenClosedTab, selectTabNumber, toggleSplit } from "./vault/tabs";

export const useSidebar = create<{ shown: boolean }>(() => ({ shown: true }));

export function runCommand(id: string): boolean {
  const s = useVault.getState();
  if (!s.vault && id !== "settings") return false;
  const notePath = s.view.kind === "note" ? s.view.path : undefined;
  switch (id) {
    case "palette":
      s.set({ paletteOpen: !s.paletteOpen });
      return true;
    case "new-page":
      void s.createNote(currentFolder(notePath), "Untitled").then((p) => s.navigate({ kind: "note", path: p }));
      return true;
    case "print":
      if (!notePath) return false;
      void printPage();
      return true;
    case "focus":
      toggleFocus();
      return true;
    case "find":
      if (!notePath) return false;
      openFind();
      return true;
    case "tasks":
      s.navigate({ kind: "tasks" });
      return true;
    case "templates":
      s.navigate({ kind: "templates" });
      return true;
    case "new-from-template":
      openTemplatePicker();
      return true;
    case "today":
      void openDailyNote();
      return true;
    case "move":
      if (!notePath) return false;
      s.set({ moving: notePath });
      return true;
    case "graph":
      s.navigate({ kind: "graph" });
      return true;
    case "sidebar":
      useSidebar.setState((x) => ({ shown: !x.shown }));
      return true;
    case "back":
      s.back();
      return true;
    case "forward":
      s.forward();
      return true;
    case "settings":
      s.set({ settingsOpen: true });
      return true;
    case "new-tab":
      newTab();
      return true;
    case "close-tab":
      closeActiveTab();
      return true;
    case "reopen-tab":
      reopenClosedTab();
      return true;
    case "next-tab":
      cycleTab(1);
      return true;
    case "prev-tab":
      cycleTab(-1);
      return true;
    case "split":
      toggleSplit();
      return true;
  }
  const n = id.match(/^tab-(\d)$/);
  if (n) {
    selectTabNumber(Number(n[1]));
    return true;
  }
  return false;
}

/** The command a key press means, if any. */
export function commandForKey(e: KeyboardEvent): string | null {
  if (e.ctrlKey && e.key === "Tab") return e.shiftKey ? "prev-tab" : "next-tab";
  const mod = e.metaKey || e.ctrlKey;
  if (!mod) return null;
  const k = e.key.toLowerCase();
  const shift = e.shiftKey;
  // Bracket, backslash and digit keys change with Shift, so use the key's position.
  switch (e.code) {
    case "BracketLeft":
      return shift ? "prev-tab" : "back";
    case "BracketRight":
      return shift ? "next-tab" : "forward";
    case "Backslash":
      return shift ? "split" : "sidebar";
  }
  const digit = e.code.match(/^Digit([1-9])$/);
  if (digit && !shift) return `tab-${digit[1]}`;
  if (k === "t") return shift ? "reopen-tab" : "new-tab";
  if (k === "w" && !shift) return "close-tab";
  if (k === "p") return useVault.getState().view.kind === "note" ? "print" : "palette";
  if (k === "k" || k === "o") return "palette";
  if (k === "n") return shift ? "new-from-template" : "new-page";
  if (k === "f") return shift ? "focus" : "find";
  if (k === "l" && !shift) return "tasks";
  if (k === "d" && !shift) return "today";
  if (k === "m" && shift) return "move";
  if (k === "g") return "graph";
  if (k === ",") return "settings";
  return null;
}
