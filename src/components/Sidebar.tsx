import { openDatabaseWizard } from "./DatabaseWizard";
import { isTemplatePath } from "../lib/vault/templateFolder";
import {
  Browsers,
  Columns,
  CheckCircle,
  BookmarkSimple,
  ClockCounterClockwise,
  CalendarDot,
  Stamp,
  DownloadSimple,
  FolderSimpleDashed,
  ArrowSquareOut,
  CaretRight,
  CaretUpDown,
  CloudArrowUp,
  Database,
  DotsThree,
  FileText,
  Folder,
  FolderPlus,
  Gear,
  Graph,
  House,
  MagnifyingGlass,
  NotePencil,
  PencilSimple,
  Plus,
  SidebarSimple,
  Trash,
  Layout,
} from "@phosphor-icons/react";
import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent as RMouseEvent } from "react";
import { backend, isTauri } from "../lib/backend";
import { create } from "zustand";
import { currentFolder } from "../lib/prefs";
import { bookmarkedPaths, isBookmarked, toggleBookmark, useBookmarks } from "../lib/vault/bookmarks";
import { newPageFromTemplate, openDailyNote, templateName, templatesNow } from "../lib/vault/daily";
import { EXPORTS, exportNote, importFiles, pickImport } from "../lib/exchange/io";
import { EXPORT_ICONS } from "./ExportMenu";
import { useDueCount } from "./TasksView";
import { newTab, openFromEvent, openSplit } from "../lib/vault/tabs";
import { useVault } from "../lib/vault/store";
import { play } from "../lib/skins/registry";
import { Popover } from "./ui/Popover";

type TreeNode = { path: string; name: string; kind: "file" | "folder"; children: TreeNode[] };

const VISIBLE = /\.(md|base|canvas)$/i;

function buildTree(files: { path: string; kind: "file" | "folder" }[]): TreeNode[] {
  const root: TreeNode = { path: "", name: "", kind: "folder", children: [] };
  const byPath = new Map<string, TreeNode>([["", root]]);
  const sorted = [...files].sort((a, b) => a.path.split("/").length - b.path.split("/").length);
  for (const f of sorted) {
    if (f.kind === "file" && !VISIBLE.test(f.path)) continue;
    // Templates have their own page (Templates in the sidebar), not a folder in the tree.
    if (isTemplatePath(f.path)) continue;
    const parentPath = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
    const parent = byPath.get(parentPath);
    if (!parent) continue;
    const node: TreeNode = { path: f.path, name: f.path.split("/").pop()!, kind: f.kind, children: [] };
    parent.children.push(node);
    byPath.set(f.path, node);
  }
  const sort = (n: TreeNode) => {
    n.children.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.kind === "folder" ? -1 : 1));
    n.children.forEach(sort);
  };
  sort(root);
  return root.children;
}

function displayName(n: TreeNode) {
  return n.kind === "file" ? n.name.replace(/\.(md|base|canvas)$/i, "") : n.name;
}

type MenuState = { x: number; y: number; node: TreeNode | null } | null;

// Drag-to-move. During dragover the browser hides the dragged data, so the
// source lives here; `target` is the folder that will receive the drop
// ("" is the vault root), so the row for that folder can light up.
const parentOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
let dragging: string | null = null;
let springTimer = 0;
let springFolder = "";
const useDrop = create<{ target: string | null }>(() => ({ target: null }));

function dropTargetFor(node: TreeNode | null): string | null {
  if (!dragging) return null;
  const target = node === null ? "" : node.kind === "folder" ? node.path : parentOf(node.path);
  if (target === parentOf(dragging) || target === dragging || target.startsWith(dragging + "/")) return null;
  return target;
}

function dragOver(e: React.DragEvent, node: TreeNode | null) {
  if (!dragging) return;
  const target = dropTargetFor(node);
  if (useDrop.getState().target !== target) useDrop.setState({ target });
  if (target !== null) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  }
  // Spring-loaded folders: hover a closed folder and it opens.
  if (node?.kind === "folder" && springFolder !== node.path) {
    clearTimeout(springTimer);
    springFolder = node.path;
    if (!useVault.getState().expanded[node.path]) springTimer = window.setTimeout(() => useVault.getState().toggleFolder(node.path, true), 650);
  }
}

function endDrag() {
  dragging = null;
  springFolder = "";
  clearTimeout(springTimer);
  useDrop.setState({ target: null });
}

function dropOn(e: React.DragEvent, node: TreeNode | null) {
  const target = dropTargetFor(node);
  const from = dragging;
  endDrag();
  if (from === null || target === null) return;
  e.preventDefault();
  e.stopPropagation();
  void useVault.getState().moveInto(from, target);
}

function Row({
  node,
  depth,
  menu,
  renaming,
  setRenaming,
}: {
  node: TreeNode;
  depth: number;
  menu: (e: RMouseEvent, n: TreeNode) => void;
  renaming: string | null;
  setRenaming: (p: string | null) => void;
}) {
  const view = useVault((s) => s.view);
  const open = useVault((s) => !!s.expanded[node.path]);
  const drop = useDrop((d) => node.kind === "folder" && d.target === node.path);
  const active = view.kind === "note" && view.path === node.path;
  const childrenRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);

  useLayoutEffect(() => {
    if (open && !wasOpen.current && childrenRef.current) {
      void play("listIn", [...childrenRef.current.children] as HTMLElement[]);
    }
    wasOpen.current = open;
  }, [open]);

  const activate = (e?: { metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean; button?: number }) => {
    const s = useVault.getState();
    if (node.kind === "folder") s.toggleFolder(node.path);
    else if (/\.canvas$/i.test(node.path)) void s.openInObsidian(node.path);
    else openFromEvent({ kind: "note", path: node.path }, e ?? {});
  };

  const icon =
    node.kind === "folder" ? (
      <Folder size={16} weight={open ? "fill" : "regular"} />
    ) : /\.base$/i.test(node.path) ? (
      <Database size={16} />
    ) : /\.canvas$/i.test(node.path) ? (
      <Layout size={16} />
    ) : (
      <FileText size={16} />
    );

  return (
    <>
      <div
        className="tree-row"
        role="treeitem"
        aria-expanded={node.kind === "folder" ? open : undefined}
        aria-current={active ? "page" : undefined}
        data-drop={drop}
        tabIndex={0}
        style={{ paddingLeft: 6 + depth * 14 }}
        draggable={renaming !== node.path}
        onDragStart={(e) => {
          dragging = node.path;
          e.dataTransfer.setData("text/x-inkwell-path", node.path);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={endDrag}
        onDragOver={(e) => dragOver(e, node)}
        onDrop={(e) => dropOn(e, node)}
        onClick={(e) => activate(e)}
        onAuxClick={(e) => e.button === 1 && node.kind === "file" && (e.preventDefault(), activate(e))}
        onKeyDown={(e) => {
          if (e.key === "Enter") activate(e);
          if (e.key === "ArrowRight" && node.kind === "folder") useVault.getState().toggleFolder(node.path, true);
          if (e.key === "ArrowLeft" && node.kind === "folder") useVault.getState().toggleFolder(node.path, false);
        }}
        onContextMenu={(e) => menu(e, node)}
      >
        {node.kind === "folder" ? (
          <span
            className="chev"
            data-open={open}
            onClick={(e) => {
              e.stopPropagation();
              useVault.getState().toggleFolder(node.path);
            }}
          >
            <CaretRight size={11} weight="bold" />
          </span>
        ) : (
          <span className="chev" style={{ visibility: "hidden" }} />
        )}
        {icon}
        {renaming === node.path ? (
          <RenameInput node={node} onDone={() => setRenaming(null)} />
        ) : (
          <span className="label">{displayName(node)}</span>
        )}
        <span className="row-actions">
          <button className="icon-btn sm" title="More" onClick={(e) => (e.stopPropagation(), menu(e, node))}>
            <DotsThree size={16} weight="bold" />
          </button>
          {node.kind === "folder" && (
            <button
              className="icon-btn sm"
              title="New page inside"
              onClick={async (e) => {
                e.stopPropagation();
                const s = useVault.getState();
                const p = await s.createNote(node.path, "Untitled");
                s.navigate({ kind: "note", path: p });
              }}
            >
              <Plus size={14} />
            </button>
          )}
        </span>
      </div>
      {node.kind === "folder" && open && (
        <div ref={childrenRef} role="group">
          {node.children.map((c) => (
            <Row key={c.path} node={c} depth={depth + 1} menu={menu} renaming={renaming} setRenaming={setRenaming} />
          ))}
          {node.children.length === 0 && (
            <div className="tree-row" style={{ paddingLeft: 26 + (depth + 1) * 14, color: "var(--text-3)" }}>
              No pages inside
            </div>
          )}
        </div>
      )}
    </>
  );
}

function RenameInput({ node, onDone }: { node: TreeNode; onDone: () => void }) {
  const ext = node.kind === "file" ? (node.name.match(/\.(md|base|canvas)$/i)?.[0] ?? "") : "";
  const [value, setValue] = useState(displayName(node));
  const done = useRef(false);
  const commit = async () => {
    if (done.current) return;
    done.current = true;
    const clean = value.replace(/[\\/:*?"<>|#^[\]]/g, " ").trim();
    if (clean && clean !== displayName(node)) {
      const folder = node.path.includes("/") ? node.path.slice(0, node.path.lastIndexOf("/") + 1) : "";
      await useVault.getState().move(node.path, folder + clean + ext);
    }
    onDone();
  };
  return (
    <input
      className="tree-rename"
      autoFocus
      value={value}
      onFocus={(e) => e.target.select()}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === "Enter") void commit();
        if (e.key === "Escape") {
          done.current = true;
          onDone();
        }
      }}
    />
  );
}

export function Sidebar({ onHide }: { onHide: () => void }) {
  const vault = useVault((s) => s.vault)!;
  const files = useVault((s) => s.files);
  const view = useVault((s) => s.view);
  const tools = useVault((s) => s.tools);
  // The templates folder setting can change; rebuild when the vault's files do.
  const tree = useMemo(() => buildTree(files), [files]);
  const rootDrop = useDrop((d) => d.target === "");
  const due = useDueCount();
  const [menu, setMenu] = useState<MenuState>(null);
  const [vaultMenu, setVaultMenu] = useState<HTMLElement | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const openMenu = (e: RMouseEvent, node: TreeNode | null) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, node });
  };

  const newPage = async (folder?: string) => {
    const s = useVault.getState();
    const here = s.view.kind === "note" ? s.view.path : undefined;
    const p = await s.createNote(folder ?? currentFolder(here), "Untitled");
    s.navigate({ kind: "note", path: p });
  };

  const sync = async () => {
    setSyncing(true);
    const out = await backend.headless(["sync", "--path", vault.path]).catch((e) => ({ stderr: String(e), stdout: "", code: 1, timedOut: false }));
    setSyncing(false);
    const ok = out.code === 0 && !out.timedOut;
    useVault.getState().toast({
      message: ok ? "Vault synced with Obsidian Sync" : `Sync failed: ${(out.stderr || out.stdout).split("\n")[0] || "unknown error"}`,
      tone: ok ? undefined : "error",
    });
    if (ok) await useVault.getState().refreshFiles();
  };

  return (
    <nav className="sidebar" aria-label="Vault">
      <div className="sidebar-top drag" data-tauri-drag-region>
        {!isTauri && <span />}
        <button className="icon-btn no-drag" title="Hide sidebar (⌘\)" onClick={onHide}>
          <SidebarSimple size={17} />
        </button>
      </div>
      <button className="vault-switch" onClick={(e) => setVaultMenu(e.currentTarget)}>
        <span className="vault-badge">{vault.name.slice(0, 1).toUpperCase()}</span>
        <span className="name">{vault.name}</span>
        <CaretUpDown size={13} style={{ marginLeft: "auto", color: "var(--text-3)" }} />
      </button>
      <button className="nav-item" onClick={() => useVault.getState().set({ paletteOpen: true })}>
        <MagnifyingGlass size={16} /> Search <kbd>⌘K</kbd>
      </button>
      <button className="nav-item" aria-current={view.kind === "home" ? "page" : undefined} onClick={() => useVault.getState().navigate({ kind: "home" })}>
        <House size={16} /> Home
      </button>
      <button className="nav-item" aria-current={view.kind === "graph" ? "page" : undefined} onClick={() => useVault.getState().navigate({ kind: "graph" })}>
        <Graph size={16} /> Graph <kbd>⌘G</kbd>
      </button>
      <button className="nav-item" onClick={() => void openDailyNote()}>
        <CalendarDot size={16} /> Today <kbd>⌘D</kbd>
      </button>
      <button className="nav-item" aria-current={view.kind === "tasks" ? "page" : undefined} onClick={() => useVault.getState().navigate({ kind: "tasks" })}>
        <CheckCircle size={16} /> Tasks {due > 0 ? <span className="nav-badge">{due}</span> : <kbd>⌘L</kbd>}
      </button>
      <button className="nav-item" onClick={() => void newPage()}>
        <NotePencil size={16} /> New page <kbd>⌘N</kbd>
      </button>
      <button className="nav-item" aria-current={view.kind === "templates" ? "page" : undefined} onClick={() => useVault.getState().navigate({ kind: "templates" })}>
        <Stamp size={16} /> Templates <kbd>⇧⌘N</kbd>
      </button>

      <QuickLists />

      <div className="sidebar-section" data-drop={rootDrop} onDragOver={(e) => dragOver(e, null)} onDrop={(e) => dropOn(e, null)}>
        <span>Pages</span>
        <span className="actions">
          <button className="icon-btn sm" title="New folder" onClick={() => void useVault.getState().createFolder("", "New folder").then(setRenaming)}>
            <FolderPlus size={14} />
          </button>
          <button className="icon-btn sm" title="New page" onClick={() => void newPage()}>
            <Plus size={14} />
          </button>
        </span>
      </div>
      <div
        className="tree"
        role="tree"
        onContextMenu={(e) => {
          if (e.target === e.currentTarget) openMenu(e, null);
        }}
        data-drop={rootDrop}
        onDragOver={(e) => {
          if (e.target === e.currentTarget) dragOver(e, null);
        }}
        onDrop={(e) => e.target === e.currentTarget && dropOn(e, null)}
      >
        {tree.map((n) => (
          <Row key={n.path} node={n} depth={0} menu={openMenu} renaming={renaming} setRenaming={setRenaming} />
        ))}
        {tree.length === 0 && <div className="muted" style={{ padding: "4px 24px" }}>This vault is empty. Create your first page.</div>}
      </div>

      <div className="sidebar-footer">
        {tools.headless && (
          <button className="nav-item" onClick={() => void sync()} disabled={syncing}>
            <CloudArrowUp size={16} /> {syncing ? "Syncing…" : "Sync now"}
          </button>
        )}
        <button className="nav-item" onClick={() => void useVault.getState().openInObsidian()}>
          <ArrowSquareOut size={16} /> Open in Obsidian
        </button>
        <button className="nav-item" onClick={() => useVault.getState().set({ settingsOpen: true })}>
          <Gear size={16} /> Settings and skins
        </button>
      </div>

      {menu && (
        <Popover anchor={new DOMRect(menu.x, menu.y, 0, 0)} onClose={() => setMenu(null)} offset={2}>
          <div className="menu" style={{ width: 220 }}>
            {(!menu.node || menu.node.kind === "folder") && (
              <>
                <button className="menu-item" onClick={() => (setMenu(null), void newPage(menu.node?.path ?? ""))}>
                  <span className="icon"><NotePencil size={17} /></span>
                  <span className="title">New page</span>
                </button>
                <button
                  className="menu-item"
                  onClick={() => {
                    setMenu(null);
                    const folder = menu.node?.path ?? "";
                    openDatabaseWizard({ folder, source: folder ? { kind: "folder", folder, subfolders: true } : undefined });
                  }}
                >
                  <span className="icon"><Database size={17} /></span>
                  <span className="title">{menu.node ? "Database of this folder" : "New database"}</span>
                </button>
                {templatesNow().map((t) => (
                  <button key={t} className="menu-item" onClick={() => (setMenu(null), void newPageFromTemplate(t, menu.node?.path ?? ""))}>
                    <span className="icon"><Stamp size={17} /></span>
                    <span className="title">New “{templateName(t)}” page</span>
                  </button>
                ))}
                <button
                  className="menu-item"
                  onClick={() => {
                    setMenu(null);
                    void useVault.getState().createFolder(menu.node?.path ?? "", "New folder").then(setRenaming);
                  }}
                >
                  <span className="icon"><FolderPlus size={17} /></span>
                  <span className="title">New folder</span>
                </button>
                <button
                  className="menu-item"
                  onClick={() => {
                    const folder = menu.node?.path ?? "";
                    setMenu(null);
                    void pickImport()
                      .then((f) => importFiles(f, folder))
                      .then((ps) => ps.length === 1 && useVault.getState().navigate({ kind: "note", path: ps[0] }));
                  }}
                >
                  <span className="icon"><DownloadSimple size={17} /></span>
                  <span className="title">Import files…</span>
                </button>
              </>
            )}
            {menu.node && (
              <>
                {menu.node.kind === "folder" && <div className="menu-sep" />}
                {menu.node.kind === "file" && /\.(md|base)$/i.test(menu.node.path) && (
                  <>
                    <button className="menu-item" onClick={() => (setMenu(null), newTab({ kind: "note", path: menu.node!.path }))}>
                      <span className="icon"><Browsers size={17} /></span>
                      <span className="title">Open in new tab</span>
                      <span className="hint">⌘ click</span>
                    </button>
                    <button className="menu-item" onClick={() => (setMenu(null), openSplit({ kind: "note", path: menu.node!.path }))}>
                      <span className="icon"><Columns size={17} /></span>
                      <span className="title">Open to the side</span>
                      <span className="hint">⌥⌘ click</span>
                    </button>
                    <div className="menu-sep" />
                  </>
                )}
                <button className="menu-item" onClick={() => (setRenaming(menu.node!.path), setMenu(null))}>
                  <span className="icon"><PencilSimple size={17} /></span>
                  <span className="title">Rename</span>
                </button>
                <button className="menu-item" onClick={() => (setMenu(null), useVault.getState().set({ moving: menu.node!.path }))}>
                  <span className="icon"><FolderSimpleDashed size={17} /></span>
                  <span className="title">Move to…</span>
                  <span className="hint">⌘⇧M</span>
                </button>
                <button className="menu-item" onClick={() => (setMenu(null), toggleBookmark(menu.node!.path))}>
                  <span className="icon"><BookmarkSimple size={17} /></span>
                  <span className="title">{isBookmarked(menu.node.path) ? "Remove bookmark" : "Bookmark"}</span>
                </button>
                {/\.md$/i.test(menu.node.path) && (
                  <>
                    <div className="menu-sep" />
                    {EXPORTS.map((f) => {
                      const Icon = EXPORT_ICONS[f.id];
                      return (
                        <button key={f.id} className="menu-item" onClick={() => (setMenu(null), void exportNote(menu.node!.path, f.id))}>
                          <span className="icon"><Icon size={17} /></span>
                          <span className="title">Export as {f.label}</span>
                        </button>
                      );
                    })}
                    <div className="menu-sep" />
                  </>
                )}
                <button className="menu-item" onClick={() => (setMenu(null), void useVault.getState().openInObsidian(menu.node!.path))}>
                  <span className="icon"><ArrowSquareOut size={17} /></span>
                  <span className="title">Open in Obsidian</span>
                </button>
                <div className="menu-sep" />
                <button className="menu-item" data-danger="true" onClick={() => (setMenu(null), void useVault.getState().trash(menu.node!.path))}>
                  <span className="icon" style={{ color: "inherit" }}><Trash size={17} /></span>
                  <span className="title">Move to trash</span>
                </button>
              </>
            )}
          </div>
        </Popover>
      )}
      {vaultMenu && (
        <Popover anchor={vaultMenu} onClose={() => setVaultMenu(null)}>
          <div className="menu" style={{ width: 236 }}>
            <div className="menu-group-label" title={vault.path} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {vault.path}
            </div>
            <button className="menu-item" onClick={() => (setVaultMenu(null), useVault.getState().closeVault())}>
              <span className="icon"><Folder size={17} /></span>
              <span className="title">All vaults</span>
            </button>
            <button className="menu-item" onClick={() => (setVaultMenu(null), void useVault.getState().openInObsidian())}>
              <span className="icon"><ArrowSquareOut size={17} /></span>
              <span className="title">Open vault in Obsidian</span>
            </button>
          </div>
        </Popover>
      )}
    </nav>
  );
}

const label = (p: string) => p.split("/").pop()!.replace(/\.(md|base|canvas)$/i, "");

function readOpen(key: string) {
  try {
    return localStorage.getItem(key) !== "0";
  } catch {
    return true;
  }
}

/** Bookmarks (shared with Obsidian) and recently opened pages, above the page tree. */
function QuickLists() {
  const items = useBookmarks((b) => b.items);
  const recent = useBookmarks((b) => b.recent);
  const files = useVault((s) => s.files);
  const view = useVault((s) => s.view);
  const [open, setOpen] = useState({ b: readOpen("inkwell.sb.bookmarks"), r: readOpen("inkwell.sb.recent") });
  const exists = useMemo(() => new Map(files.map((f) => [f.path, f.kind])), [files]);
  const marks = bookmarkedPaths(items).filter((p) => exists.has(p));
  const recents = recent.filter((p) => exists.get(p) === "file" && !marks.includes(p) && !isTemplatePath(p)).slice(0, 5);
  const toggle = (k: "b" | "r") => {
    const next = { ...open, [k]: !open[k] };
    setOpen(next);
    try {
      localStorage.setItem(k === "b" ? "inkwell.sb.bookmarks" : "inkwell.sb.recent", next[k] ? "1" : "0");
    } catch {
      /* ignore */
    }
  };
  const go = (p: string, e?: React.MouseEvent | React.KeyboardEvent) => {
    const s = useVault.getState();
    if (exists.get(p) !== "folder" && e && ("button" in e ? e.button === 1 || e.metaKey || e.ctrlKey : e.metaKey)) return openFromEvent({ kind: "note", path: p }, e as React.MouseEvent);
    if (exists.get(p) === "folder") {
      // Reveal the folder in the tree.
      const parts = p.split("/");
      parts.forEach((_, i) => s.toggleFolder(parts.slice(0, i + 1).join("/"), true));
    } else s.navigate({ kind: "note", path: p });
  };
  const row = (p: string, icon: React.ReactNode, remove?: () => void) => (
    <div
      key={p}
      className="tree-row quick-row"
      role="button"
      tabIndex={0}
      aria-current={view.kind === "note" && view.path === p ? "page" : undefined}
      onClick={(e) => go(p, e)}
      onAuxClick={(e) => e.button === 1 && go(p, e)}
      onKeyDown={(e) => e.key === "Enter" && go(p, e)}
      title={p}
    >
      <span className="icon">{icon}</span>
      <span className="label">{label(p)}</span>
      {remove && (
        <button
          className="quick-remove"
          aria-label={`Remove ${label(p)} from bookmarks`}
          onClick={(e) => {
            e.stopPropagation();
            remove();
          }}
        >
          ×
        </button>
      )}
    </div>
  );
  return (
    <>
      {marks.length > 0 && (
        <>
          <button className="sidebar-section quick-head" aria-expanded={open.b} onClick={() => toggle("b")}>
            <span>Bookmarks</span>
            <CaretRight size={11} className="quick-chev" data-open={open.b} />
          </button>
          {open.b && (
            <div className="quick-list">
              {marks.map((p) =>
                row(p, exists.get(p) === "folder" ? <Folder size={16} /> : <BookmarkSimple size={16} />, () => toggleBookmark(p)),
              )}
            </div>
          )}
        </>
      )}
      {recents.length > 0 && (
        <>
          <button className="sidebar-section quick-head" aria-expanded={open.r} onClick={() => toggle("r")}>
            <span>Recent</span>
            <CaretRight size={11} className="quick-chev" data-open={open.r} />
          </button>
          {open.r && <div className="quick-list">{recents.map((p) => row(p, <ClockCounterClockwise size={16} />))}</div>}
        </>
      )}
    </>
  );
}
