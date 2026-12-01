// Bookmarks (shared with Obsidian through .obsidian/bookmarks.json) and the
// pages you opened recently (per vault, on this device).
import { create } from "zustand";
import { backend } from "../backend";
import { moveListeners, useVault } from "./store";

type Item = { type: string; ctime?: number; path?: string; title?: string; items?: Item[]; [k: string]: unknown };

type State = {
  /** Obsidian's full list, groups and unknown types included, written back untouched. */
  items: Item[];
  recent: string[];
};

export const useBookmarks = create<State>(() => ({ items: [], recent: [] }));

/** File and folder bookmarks, groups flattened, in Obsidian's order. */
export function bookmarkedPaths(items: Item[]): string[] {
  const out: string[] = [];
  const walk = (list: Item[]) => {
    for (const i of list) {
      if ((i.type === "file" || i.type === "folder") && i.path) out.push(i.path);
      if (i.type === "group" && i.items) walk(i.items);
    }
  };
  walk(items);
  return out;
}

const recentKey = (vault: string) => `inkwell.recent:${vault}`;

async function load() {
  const v = useVault.getState().vault;
  if (!v) return useBookmarks.setState({ items: [], recent: [] });
  let items: Item[] = [];
  try {
    items = JSON.parse((await backend.readConfig(v.path, "bookmarks.json")) ?? "{}").items ?? [];
  } catch {
    items = [];
  }
  let recent: string[] = [];
  try {
    recent = JSON.parse(localStorage.getItem(recentKey(v.path)) ?? "[]");
  } catch {
    /* none */
  }
  useBookmarks.setState({ items, recent });
}

async function save(items: Item[]) {
  useBookmarks.setState({ items });
  const v = useVault.getState().vault;
  if (!v) return;
  try {
    // Keep any other keys Obsidian stores alongside the list.
    const prev = JSON.parse((await backend.readConfig(v.path, "bookmarks.json")) ?? "{}");
    await backend.writeConfig(v.path, "bookmarks.json", JSON.stringify({ ...prev, items }, null, 2));
  } catch (e) {
    useVault.getState().toast({ message: `Couldn’t save bookmarks: ${String(e)}`, tone: "error" });
  }
}

function saveRecent(recent: string[]) {
  useBookmarks.setState({ recent });
  const v = useVault.getState().vault;
  try {
    if (v) localStorage.setItem(recentKey(v.path), JSON.stringify(recent));
  } catch {
    /* private mode */
  }
}

export function isBookmarked(path: string) {
  return bookmarkedPaths(useBookmarks.getState().items).includes(path);
}

export function toggleBookmark(path: string) {
  const { items } = useBookmarks.getState();
  const strip = (list: Item[]): Item[] =>
    list.filter((i) => !((i.type === "file" || i.type === "folder") && i.path === path)).map((i) => (i.items ? { ...i, items: strip(i.items) } : i));
  const on = isBookmarked(path);
  const isFolder = useVault.getState().files.some((f) => f.path === path && f.kind === "folder");
  void save(on ? strip(items) : [...items, { type: isFolder ? "folder" : "file", ctime: Date.now(), path }]);
  const name = path.split("/").pop()!.replace(/\.(md|base)$/i, "");
  useVault.getState().toast({ message: on ? `Removed “${name}” from bookmarks` : `Bookmarked “${name}”` });
}

// Load per vault; remember opened pages; follow moves and renames.
useVault.subscribe((s, prev) => {
  if (s.vault !== prev.vault) void load();
  if (s.view !== prev.view && s.view.kind === "note") {
    const path = s.view.path;
    const { recent } = useBookmarks.getState();
    if (recent[0] !== path) saveRecent([path, ...recent.filter((p) => p !== path)].slice(0, 12));
  }
});

moveListeners.add((moved) => {
  const { items, recent } = useBookmarks.getState();
  const remap = (list: Item[]): Item[] => list.map((i) => ({ ...i, ...(i.path ? { path: moved(i.path) } : {}), ...(i.items ? { items: remap(i.items) } : {}) }));
  const next = remap(items);
  if (JSON.stringify(next) !== JSON.stringify(items)) void save(next);
  saveRecent(recent.map(moved));
});
