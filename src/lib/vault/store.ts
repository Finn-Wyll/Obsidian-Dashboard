// App state: the open vault, its files and notes, navigation, and every
// operation that changes the vault.
import { prefs } from "../prefs";
import { create } from "zustand";
import { backend, type FileEntry, type ToolStatus, type VaultInfo } from "../backend";
import { extractLinks, extractTags, linkTextFor, resolveLink, rewriteLinks } from "./links";
import { emitSkinEvent } from "../skins/registry";

export type Note = {
  path: string;
  content: string;
  mtime: number;
  /** Resolved vault paths this note links to (unresolved links keep their raw target). */
  links: { target: string; resolved: string | null; embed: boolean }[];
  tags: string[];
};

/** `id` stays the same when the open page is renamed, so the editor keeps focus. */
export type View =
  | { kind: "home" }
  | { kind: "note"; path: string; id?: number }
  | { kind: "graph" }
  /** A folder listing (phone layout). */
  | { kind: "folder"; path: string }
  /** Search screen (phone layout). */
  | { kind: "search"; q?: string }
  /** Every to-do in the vault. */
  | { kind: "tasks" }
  /** Templates: manage them, ready-made ones, settings. */
  | { kind: "templates" };

let viewId = 1;

/** Note views carry an id so the editor survives renames; new views get a fresh one. */
export function withId(view: View): View {
  return view.kind === "note" && view.id === undefined ? { ...view, id: viewId++ } : view;
}

/** Where to open something: this tab, a new tab, or the other side of a split. */
export type OpenMode = "here" | "tab" | "side";
let opener: ((view: View, mode: OpenMode) => void) | null = null;
/** The tabs module registers how to open in a new tab or split. */
export function setOpener(fn: typeof opener) {
  opener = fn;
}
/** Opens a view in this tab, a new tab or the split (desktop). */
export function openView(view: View, mode: OpenMode = "here") {
  if (mode !== "here" && opener) opener(view, mode);
  else useVault.getState().navigate(view);
}
/** ⌘-click opens in a new tab; ⌘⌥-click opens to the side. */
export function modeFor(e: { metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean; button?: number }): OpenMode {
  if (e.button === 1) return "tab";
  if (e.metaKey || e.ctrlKey) return e.altKey ? "side" : "tab";
  return "here";
}

export type Toast = { id: number; message: string; action?: { label: string; run: () => void }; tone?: "error" };

type State = {
  vault: VaultInfo | null;
  loading: boolean;
  files: FileEntry[];
  notes: Record<string, Note>;
  backlinks: Record<string, string[]>;
  tools: ToolStatus;
  view: View;
  history: View[];
  historyIndex: number;
  /** Bumped when a note changes on disk from outside the app. */
  externalVersion: Record<string, number>;
  toasts: Toast[];
  paletteOpen: boolean;
  settingsOpen: boolean;
  inspectorOpen: boolean;
  expanded: Record<string, boolean>;
  /** Page or folder whose "Move to…" picker is open. */
  moving: string | null;
};

type Actions = {
  openVault(v: VaultInfo): Promise<void>;
  closeVault(): void;
  refreshFiles(): Promise<void>;
  /** Re-read the vault (used on iOS when returning to the app, and pull-to-refresh). */
  rescan(): Promise<void>;
  navigate(view: View, opts?: { replace?: boolean }): void;
  back(): void;
  forward(): void;
  openLink(target: string, from: string, opts?: { create?: boolean; mode?: OpenMode }): Promise<void>;
  saveNote(path: string, content: string): Promise<void>;
  createNote(folder?: string, name?: string, content?: string): Promise<string>;
  createFolder(parent?: string, name?: string): Promise<string>;
  move(from: string, to: string): Promise<string | null>;
  /** Move a page or folder into `folder` ("" is the vault root), keeping its name. */
  moveInto(path: string, folder: string): Promise<string | null>;
  trash(path: string): Promise<void>;
  openInObsidian(path?: string): Promise<void>;
  toast(t: Omit<Toast, "id">): void;
  dismissToast(id: number): void;
  set(p: Partial<State>): void;
  toggleFolder(path: string, open?: boolean): void;
};

const selfWrites = new Map<string, string>();
/** Told how paths changed after a move or rename (bookmarks, recents). */
export const moveListeners = new Set<(moved: (path: string) => string) => void>();
let unwatch: (() => void) | null = null;
let toastId = 1;

function isNotePath(p: string) {
  return /\.(md|base)$/i.test(p);
}

function buildNote(path: string, content: string, mtime: number, allPaths: string[]): Note {
  const isMd = /\.md$/i.test(path);
  return {
    path,
    content,
    mtime,
    links: isMd
      ? extractLinks(content).map((l) => ({ ...l, resolved: resolveLink(l.target, path, allPaths) }))
      : [],
    tags: isMd ? extractTags(content) : [],
  };
}

function computeBacklinks(notes: Record<string, Note>) {
  const back: Record<string, string[]> = {};
  for (const n of Object.values(notes)) {
    for (const l of n.links) {
      if (!l.resolved || l.resolved === n.path) continue;
      (back[l.resolved] ??= []).includes(n.path) || back[l.resolved].push(n.path);
    }
  }
  return back;
}

function relink(notes: Record<string, Note>, paths: string[]) {
  const out: Record<string, Note> = {};
  for (const n of Object.values(notes)) out[n.path] = buildNote(n.path, n.content, n.mtime, paths);
  return out;
}

export function uniqueName(existing: Set<string>, folder: string, base: string, ext: string) {
  const prefix = folder ? folder + "/" : "";
  let candidate = `${prefix}${base}${ext}`;
  for (let i = 1; existing.has(candidate.toLowerCase()); i++) candidate = `${prefix}${base} ${i}${ext}`;
  return candidate;
}

const LAST_VAULT_KEY = "inkwell.lastVault";
export function rememberedVault(): string | null {
  try {
    return localStorage.getItem(LAST_VAULT_KEY);
  } catch {
    return null;
  }
}

const VAULT_STATS_KEY = "inkwell.vaultStats";
export type VaultStats = { opened: number; pages: number; folders: number; recent: string[] };

/** What we remember about each vault, for the dashboard cards. */
export function vaultStats(): Record<string, VaultStats> {
  try {
    return JSON.parse(localStorage.getItem(VAULT_STATS_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function recordStats(path: string, files: FileEntry[], notes: Record<string, Note>) {
  try {
    const all = vaultStats();
    all[path] = {
      opened: Date.now(),
      pages: files.filter((f) => f.kind === "file" && /\.md$/i.test(f.path)).length,
      folders: files.filter((f) => f.kind === "folder").length,
      recent: Object.values(notes)
        .sort((a, b) => b.mtime - a.mtime)
        .slice(0, 3)
        .map((n) => n.path.split("/").pop()!.replace(/\.md$/i, "")),
    };
    localStorage.setItem(VAULT_STATS_KEY, JSON.stringify(all));
  } catch {
    /* private mode */
  }
}

export const useVault = create<State & Actions>((set, get) => ({
  vault: null,
  loading: false,
  files: [],
  notes: {},
  backlinks: {},
  tools: { obsidianCli: null, headless: null },
  view: { kind: "home" },
  history: [{ kind: "home" }],
  historyIndex: 0,
  externalVersion: {},
  toasts: [],
  paletteOpen: false,
  settingsOpen: false,
  inspectorOpen: prefs().linksPanel,
  expanded: {},
  moving: null,

  set: (p) => set(p),

  async moveInto(path, folder) {
    const name = path.split("/").pop()!;
    const parent = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    if (folder === parent) return path;
    if (folder === path || folder.startsWith(path + "/")) {
      get().toast({ message: "A folder can’t be moved into itself.", tone: "error" });
      return null;
    }
    const to = folder ? `${folder}/${name}` : name;
    if (get().files.some((f) => f.path.toLowerCase() === to.toLowerCase())) {
      get().toast({ message: `“${folder || "The vault root"}” already has something called “${name}”.`, tone: "error" });
      return null;
    }
    const moved = await get().move(path, to);
    if (moved) {
      if (folder) get().toggleFolder(folder, true);
      get().toast({
        message: `Moved “${name.replace(/\.(md|base)$/i, "")}” to ${folder ? folder.split("/").pop() : "the vault root"}`,
        action: { label: "Undo", run: () => void get().moveInto(moved, parent) },
      });
    }
    return moved;
  },

  async openVault(v) {
    set({ loading: true });
    const vault = await backend.openVault(v.path);
    const [files, raw, tools] = await Promise.all([
      backend.listFiles(vault.path),
      backend.readNotes(vault.path),
      backend.toolStatus().catch(() => ({ obsidianCli: null, headless: null })),
    ]);
    const paths = files.filter((f) => f.kind === "file").map((f) => f.path);
    const notes: Record<string, Note> = {};
    for (const r of raw) notes[r.path] = buildNote(r.path, r.content, r.mtime, paths);
    try {
      localStorage.setItem(LAST_VAULT_KEY, vault.path);
    } catch {
      /* private mode */
    }
    recordStats(vault.path, files, notes);
    const first: View = { kind: "home" };
    set({
      vault: { ...vault, name: v.name || vault.name },
      files,
      notes,
      backlinks: computeBacklinks(notes),
      tools,
      loading: false,
      view: first,
      history: [first],
      historyIndex: 0,
    });
    unwatch?.();
    unwatch = await backend.watch(vault.path, (changed) => void onExternalChange(changed));
  },

  closeVault() {
    unwatch?.();
    unwatch = null;
    const v = get().vault;
    if (v) recordStats(v.path, get().files, get().notes);
    // The last vault stays remembered: the dashboard centres on it.
    set({ vault: null, files: [], notes: {}, backlinks: {}, view: { kind: "home" } });
  },

  async refreshFiles() {
    const v = get().vault;
    if (!v) return;
    const files = await backend.listFiles(v.path);
    set({ files });
  },

  async rescan() {
    const v = get().vault;
    if (!v) return;
    const [files, raw] = await Promise.all([backend.listFiles(v.path), backend.readNotes(v.path)]);
    const paths = files.filter((f) => f.kind === "file").map((f) => f.path);
    const prev = get().notes;
    const externalVersion = { ...get().externalVersion };
    const notes: Record<string, Note> = {};
    let changed = false;
    for (const r of raw) {
      const old = prev[r.path];
      if (old && old.content === r.content) {
        notes[r.path] = old;
        continue;
      }
      if (selfWrites.get(r.path) === r.content) {
        selfWrites.delete(r.path);
      } else if (old) {
        externalVersion[r.path] = (externalVersion[r.path] ?? 0) + 1;
      }
      notes[r.path] = buildNote(r.path, r.content, r.mtime, paths);
      changed = true;
    }
    if (Object.keys(prev).some((p) => !(p in notes))) changed = true;
    const relinked = changed ? relink(notes, paths) : prev;
    set({ files, ...(changed ? { notes: relinked, backlinks: computeBacklinks(relinked), externalVersion } : {}) });
  },

  navigate(view, opts) {
    const { history, historyIndex } = get();
    const current = history[historyIndex];
    const samePath = !("path" in view) || (current as { path?: string }).path === view.path;
    if (current.kind === view.kind && samePath) return;
    view = withId(view);
    if (opts?.replace) {
      const h = [...history];
      h[historyIndex] = view;
      set({ view, history: h });
      return;
    }
    const h = [...history.slice(0, historyIndex + 1), view].slice(-100);
    set({ view, history: h, historyIndex: h.length - 1 });
    if (view.kind === "note") {
      // Reveal the note in the sidebar.
      const parts = view.path.split("/");
      const expanded = { ...get().expanded };
      for (let i = 1; i < parts.length; i++) expanded[parts.slice(0, i).join("/")] = true;
      set({ expanded });
    }
  },
  back() {
    const { history, historyIndex } = get();
    if (historyIndex > 0) set({ historyIndex: historyIndex - 1, view: history[historyIndex - 1] });
  },
  forward() {
    const { history, historyIndex } = get();
    if (historyIndex < history.length - 1) set({ historyIndex: historyIndex + 1, view: history[historyIndex + 1] });
  },

  async openLink(target, from, opts) {
    const paths = get().files.filter((f) => f.kind === "file").map((f) => f.path);
    const resolved = resolveLink(target, from, paths);
    if (resolved) {
      if (isNotePath(resolved)) openView({ kind: "note", path: resolved }, opts?.mode);
      else void get().openInObsidian(resolved);
      return;
    }
    if (opts?.create === false) return;
    // Like Obsidian: clicking an unresolved link creates the note.
    const clean = target.split("#")[0].trim();
    const folder = clean.includes("/") ? clean.slice(0, clean.lastIndexOf("/")) : "";
    const name = clean.split("/").pop() || "Untitled";
    const path = await get().createNote(folder, name);
    openView({ kind: "note", path }, opts?.mode);
  },

  async saveNote(path, content) {
    const v = get().vault;
    if (!v) return;
    const prev = get().notes[path];
    if (prev && prev.content === content) return;
    selfWrites.set(path, content);
    try {
      const mtime = await backend.writeText(v.path, path, content);
      const paths = get().files.filter((f) => f.kind === "file").map((f) => f.path);
      const notes = { ...get().notes, [path]: buildNote(path, content, mtime, paths) };
      set({ notes, backlinks: computeBacklinks(notes) });
      emitSkinEvent("save", document.querySelector(".saved-state, .m-navbar"));
    } catch (e) {
      get().toast({ message: `Could not save ${path}: ${String(e)}`, tone: "error" });
    }
  },

  async createNote(folder = "", name, content = "") {
    const v = get().vault!;
    const existing = new Set(get().files.map((f) => f.path.toLowerCase()));
    const path = uniqueName(existing, folder, (name || "Untitled").replace(/[\\/:]/g, "-"), ".md");
    selfWrites.set(path, content);
    const mtime = await backend.writeText(v.path, path, content);
    await get().refreshFiles();
    const paths = get().files.filter((f) => f.kind === "file").map((f) => f.path);
    const notes = relink({ ...get().notes, [path]: buildNote(path, content, mtime, paths) }, paths);
    set({ notes, backlinks: computeBacklinks(notes) });
    emitSkinEvent("create", document.activeElement && document.activeElement !== document.body ? document.activeElement : null);
    return path;
  },

  async createFolder(parent = "", name = "New folder") {
    const v = get().vault!;
    const existing = new Set(get().files.map((f) => f.path.toLowerCase()));
    const path = uniqueName(existing, parent, name, "");
    await backend.createFolder(v.path, path);
    await get().refreshFiles();
    get().toggleFolder(path, true);
    return path;
  },

  async move(from, to) {
    const v = get().vault!;
    if (from === to) return to;
    const before = get().files.filter((f) => f.kind === "file").map((f) => f.path);
    const isFolder = get().files.some((f) => f.path === from && f.kind === "folder");
    let viaCli = false;

    // Prefer the official CLI: Obsidian updates every link to the file itself.
    if (get().tools.obsidianCli) {
      try {
        const out = await backend.obsidianCli([`vault=${v.name}`, "move", `path=${from}`, `to=${to}`], v.path);
        const files = await backend.listFiles(v.path);
        viaCli =
          !out.timedOut &&
          files.some((f) => f.path === to) &&
          !files.some((f) => f.path === from && from.toLowerCase() !== to.toLowerCase());
      } catch {
        viaCli = false;
      }
    }
    if (!viaCli) {
      try {
        await backend.rename(v.path, from, to);
      } catch (e) {
        get().toast({ message: String(e), tone: "error" });
        return null;
      }
    }
    await get().refreshFiles();
    const after = get().files.filter((f) => f.kind === "file").map((f) => f.path);

    // Re-key notes under their new paths.
    const moved = (p: string) => (p === from ? to : isFolder && p.startsWith(from + "/") ? to + p.slice(from.length) : p);
    let notes: Record<string, Note> = {};
    for (const n of Object.values(get().notes)) notes[moved(n.path)] = { ...n, path: moved(n.path) };

    if (viaCli) {
      // Obsidian rewrote links on disk; reload the notes it may have touched.
      const raw = await backend.readNotes(v.path);
      notes = {};
      for (const r of raw) notes[r.path] = buildNote(r.path, r.content, r.mtime, after);
    } else {
      // Rewrite links ourselves, the way Obsidian would.
      const pairs = before.filter((p) => moved(p) !== p).map((p) => [p, moved(p)] as const);
      const oldPathOf = new Map(pairs.map(([a, b]) => [b, a]));
      for (const n of Object.values(notes)) {
        let content = n.content;
        // Links resolve relative to where the note was before the move.
        const fromNote = oldPathOf.get(n.path) ?? n.path;
        for (const [a, b] of pairs) content = rewriteLinks(content, fromNote, a, b, before, after);
        if (content !== n.content) {
          selfWrites.set(n.path, content);
          await backend.writeText(v.path, n.path, content);
          notes[n.path] = { ...n, content };
        }
      }
    }
    notes = relink(notes, after);
    const history = get().history.map((h) => (h.kind === "note" ? { ...h, path: moved(h.path) } : h));
    const current = get().view;
    set({
      notes,
      backlinks: computeBacklinks(notes),
      history,
      view: current.kind === "note" ? { ...current, path: moved(current.path) } : current,
    });
    for (const fn of moveListeners) fn(moved);
    return to;
  },

  async trash(path) {
    const v = get().vault!;
    const row = [...document.querySelectorAll<HTMLElement>(".tree-row[aria-current='page'], .m-swipe")].find((el) =>
      el.textContent?.includes(path.split("/").pop()!.replace(/\.(md|base)$/i, "")),
    );
    emitSkinEvent("delete", row ?? null);
    let trashed: string | null = null;
    try {
      trashed = await backend.trash(v.path, path);
    } catch (e) {
      get().toast({ message: String(e), tone: "error" });
      return;
    }
    await get().refreshFiles();
    const notes = { ...get().notes };
    for (const k of Object.keys(notes)) if (k === path || k.startsWith(path + "/")) delete notes[k];
    const paths = get().files.filter((f) => f.kind === "file").map((f) => f.path);
    const relinked = relink(notes, paths);
    const view = get().view;
    const gone = view.kind === "note" && (view.path === path || view.path.startsWith(path + "/"));
    set({ notes: relinked, backlinks: computeBacklinks(relinked), ...(gone ? { view: { kind: "home" as const } } : {}) });
    const name = path.split("/").pop()!.replace(/\.md$/i, "");
    get().toast({
      message: `Moved “${name}” to the vault trash`,
      action: {
        label: "Undo",
        run: async () => {
          await backend.rename(v.path, trashed!, path);
          const raw = await backend.readNotes(v.path);
          await get().refreshFiles();
          const all = get().files.filter((f) => f.kind === "file").map((f) => f.path);
          const restored: Record<string, Note> = {};
          for (const r of raw) restored[r.path] = buildNote(r.path, r.content, r.mtime, all);
          set({ notes: restored, backlinks: computeBacklinks(restored) });
        },
      },
    });
  },

  async openInObsidian(path) {
    const v = get().vault;
    if (!v) return;
    // Prefer the official CLI; fall back to the obsidian:// URI scheme.
    if (get().tools.obsidianCli && path) {
      try {
        const out = await backend.obsidianCli([`vault=${v.name}`, "open", `path=${path}`], v.path);
        if (!out.timedOut && !/error/i.test(out.stdout + out.stderr)) return;
      } catch {
        /* fall through */
      }
    }
    const file = path ? `&file=${encodeURIComponent(path)}` : "";
    await backend.openUrl(`obsidian://open?vault=${encodeURIComponent(v.name)}${file}`);
  },

  toast(t) {
    const id = toastId++;
    set({ toasts: [...get().toasts, { ...t, id }] });
    setTimeout(() => get().dismissToast(id), t.action ? 7000 : 4000);
  },
  dismissToast(id) {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
  toggleFolder(path, open) {
    const expanded = { ...get().expanded };
    expanded[path] = open ?? !expanded[path];
    set({ expanded });
  },
}));

async function onExternalChange(changed: string[]) {
  const s = useVault.getState();
  const v = s.vault;
  if (!v) return;
  const files = await backend.listFiles(v.path);
  const paths = files.filter((f) => f.kind === "file").map((f) => f.path);
  const exists = new Set(paths);
  let notes = { ...s.notes };
  const externalVersion = { ...s.externalVersion };
  let touched = false;
  for (const p of changed) {
    if (!isNotePath(p)) continue;
    if (!exists.has(p)) {
      if (notes[p]) {
        delete notes[p];
        touched = true;
      }
      continue;
    }
    let content: string;
    try {
      content = await backend.readText(v.path, p);
    } catch {
      continue;
    }
    if (selfWrites.get(p) === content) continue; // our own save echoing back
    selfWrites.delete(p);
    if (notes[p]?.content === content) continue;
    const entry = files.find((f) => f.path === p);
    notes[p] = buildNote(p, content, entry?.mtime ?? Date.now(), paths);
    externalVersion[p] = (externalVersion[p] ?? 0) + 1;
    touched = true;
  }
  if (touched) notes = relink(notes, paths);
  useVault.setState({
    files,
    ...(touched ? { notes, backlinks: computeBacklinks(notes), externalVersion } : {}),
  });
}

export function notePaths(): string[] {
  return useVault.getState().files.filter((f) => f.kind === "file").map((f) => f.path);
}

export function linkTarget(path: string): string {
  return linkTextFor(path, notePaths());
}
