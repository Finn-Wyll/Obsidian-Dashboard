import {
  DotsThree,
  BookmarkSimple,
  ClockCounterClockwise,
  Stamp,
  DownloadSimple,
  FolderSimpleDashed,
  ArrowSquareOut,
  CaretRight,
  Database,
  FileText,
  Folder,
  FolderPlus,
  Graph,
  Info,
  MagnifyingGlass,
  NotePencil,
  PencilSimple,
  SlidersHorizontal,
  Trash,
} from "@phosphor-icons/react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { backend, isTauri, type VaultInfo } from "../lib/backend";
import { searchNotes } from "../lib/vault/search";
import { useVault } from "../lib/vault/store";
import { splitFrontmatter } from "../lib/markdown/note";
import { NotePage } from "../components/NotePage";
import { GraphCanvas } from "../components/GraphCanvas";
import { GraphControls, useGraphSettings } from "../components/GraphView";
import type { Editor } from "../components/editor/schema";
import { Screen } from "./Screen";
import { Sheet } from "./Sheet";
import { SwipeRow } from "./SwipeRow";
import { KeyboardToolbar } from "./KeyboardToolbar";
import { BlockDrag } from "./BlockDrag";
import { NewVaultCard, VaultDeck } from "../components/dashboard/VaultDeck";
import { useVaultDeck } from "../components/dashboard/Dashboard";
import { EXPORTS, exportNote, importFiles, pickImport } from "../lib/exchange/io";
import { EXPORT_ICONS } from "../components/ExportMenu";
import { MoveList } from "../components/MoveDialog";
import { selectTab } from "./tabs";
import { headingsOf, Outline } from "../components/Outline";
import { openFind } from "../components/FindBar";
import { HistoryPanel } from "../components/HistoryDialog";
import { TasksView } from "../components/TasksView";
import { isBookmarked, toggleBookmark } from "../lib/vault/bookmarks";
import { newPageFromTemplate, templateName, templatesNow } from "../lib/vault/daily";

const VISIBLE = /\.(md|base)$/i;

function ago(ms: number) {
  const d = (Date.now() - ms) / 1000;
  if (d < 60) return "Just now";
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function preview(content: string) {
  return splitFrontmatter(content)
    .body.replace(/^>\s*\[![^\]]+\][+-]?/gm, "")
    .replace(/!?\[\[([^\]|]+)(\|([^\]]+))?\]\]/g, (_, a, __, b) => b ?? a)
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, "")
    .replace(/\|/g, " ")
    .replace(/[#>*_`=~]|^\s*[-+]\s(\[.\]\s)?/gm, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
}

async function newPage(folder: string) {
  const s = useVault.getState();
  const p = await s.createNote(folder, "Untitled");
  s.navigate({ kind: "note", path: p });
}

/** Rename via a small sheet with a text field. */
function RenameSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const isFolder = useVault.getState().files.some((f) => f.path === path && f.kind === "folder");
  const ext = isFolder ? "" : (path.match(/\.(md|base)$/i)?.[0] ?? "");
  const name = path.split("/").pop()!.slice(0, ext ? -ext.length : undefined);
  const [value, setValue] = useState(name);
  const save = async () => {
    const clean = value.replace(/[\\/:*?"<>|#^[\]]/g, " ").trim();
    if (clean && clean !== name) {
      const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
      await useVault.getState().move(path, folder + clean + ext);
    }
    onClose();
  };
  return (
    <Sheet
      title="Rename"
      onClose={onClose}
      detents={["medium"]}
      headerRight={
        <button className="m-text-btn strong" onClick={() => void save()}>
          Save
        </button>
      }
    >
      <div className="m-group">
        <label className="m-field">
          <span>Name</span>
          <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void save()} />
        </label>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------

/** One row in a folder: memoised, so only rows whose page changed redraw. */
const EntryRow = memo(function EntryRow({
  path,
  name,
  mtime,
  folder = false,
  count = 0,
  content,
  onRename,
}: {
  path: string;
  name: string;
  mtime: number;
  folder?: boolean;
  count?: number;
  content?: string;
  onRename: (p: string) => void;
}) {
  const text = useMemo(() => (content !== undefined && !/\.base$/i.test(path) ? preview(content) : ""), [content, path]);
  return (
    <SwipeRow
      label={name}
      onTap={() => useVault.getState().navigate(folder ? { kind: "folder", path } : { kind: "note", path })}
      actions={[
        { label: "Delete", tone: "danger", icon: <Trash size={20} />, run: () => void useVault.getState().trash(path) },
        { label: "Move", icon: <FolderSimpleDashed size={20} />, run: () => useVault.getState().set({ moving: path }) },
        { label: "Rename", icon: <PencilSimple size={20} />, run: () => onRename(path) },
      ]}
    >
      <div className="m-row">
        <span className="m-row-icon" data-kind={folder ? "folder" : "page"}>
          {folder ? <Folder size={22} weight="fill" /> : /\.base$/i.test(path) ? <Database size={21} /> : <FileText size={21} />}
        </span>
        <span className="m-row-text">
          <span className="m-row-title">{name.replace(VISIBLE, "")}</span>
          {!folder && (
            <span className="m-row-sub">
              <span className="m-row-date">{ago(mtime)}</span>
              {text && <span> {text}</span>}
            </span>
          )}
        </span>
        {folder && <span className="m-row-count">{count}</span>}
        {folder && <CaretRight size={15} weight="bold" className="m-chevron" />}
      </div>
    </SwipeRow>
  );
});

export function BrowseScreen({ folder, backLabel }: { folder: string; backLabel: string | null }) {
  const vault = useVault((s) => s.vault)!;
  const files = useVault((s) => s.files);
  // Only this folder's pages: a save elsewhere doesn't redraw the list, and a
  // save here redraws just that one (memoised) row.
  const folderNotes = useVault((s) => {
    const prefix = folder ? folder + "/" : "";
    let sig = "";
    for (const n of Object.values(s.notes)) if (n.path.startsWith(prefix) && !n.path.slice(prefix.length).includes("/")) sig += n.path + "\u0000" + n.mtime + "\u0001";
    return sig;
  });
  const notes = useMemo(() => useVault.getState().notes, [folderNotes]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useRef<HTMLDivElement>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [more, setMore] = useState(false);

  const entries = useMemo(() => {
    const prefix = folder ? folder + "/" : "";
    return files
      .filter((f) => f.path.startsWith(prefix) && !f.path.slice(prefix.length).includes("/"))
      .filter((f) => f.kind === "folder" || VISIBLE.test(f.path))
      .sort((a, b) => (a.kind === b.kind ? (a.kind === "folder" ? a.name.localeCompare(b.name) : b.mtime - a.mtime) : a.kind === "folder" ? -1 : 1));
  }, [files, folder]);
  const pageCount = entries.filter((e) => e.kind === "file").length;


  const title = folder ? folder.split("/").pop()! : vault.name;
  const childCount = (p: string) => files.filter((f) => f.path.startsWith(p + "/") && !f.path.slice(p.length + 1).includes("/") && (f.kind === "folder" || VISIBLE.test(f.path))).length;

  return (
    <Screen
      title={title}
      backLabel={backLabel}
      className="m-pages"
      right={
        <>
          <button className="m-glass-btn m-glass" aria-label="More" onClick={() => setMore(true)}>
            <DotsThree size={24} weight="bold" />
          </button>
          <button className="m-glass-btn m-glass" aria-label="New page" onClick={() => void newPage(folder)}>
            <NotePencil size={21} />
          </button>
        </>
      }
    >
      <button className="m-search-field" onClick={() => selectTab("search")}>
        <MagnifyingGlass size={17} /> Search {folder ? title : "pages"}
      </button>
      <p className="m-count">
        {pageCount} {pageCount === 1 ? "page" : "pages"}
      </p>
      {entries.length === 0 ? (
        <div className="m-empty">
          <p>No pages here yet.</p>
          <button className="m-filled-btn" onClick={() => void newPage(folder)}>
            <NotePencil size={18} /> New page
          </button>
        </div>
      ) : (
        <div className="m-group" ref={list}>
          {entries.map((f) =>
            f.kind === "folder" ? (
              <EntryRow key={f.path} path={f.path} name={f.name} mtime={f.mtime} folder count={childCount(f.path)} onRename={setRenaming} />
            ) : (
              <EntryRow key={f.path} path={f.path} name={f.name} mtime={f.mtime} content={notes[f.path]?.content} onRename={setRenaming} />
            ),
          )}
        </div>
      )}
      {renaming && <RenameSheet path={renaming} onClose={() => setRenaming(null)} />}
      {more && (
        <Sheet title={title} onClose={() => setMore(false)} detents={["medium"]}>
          <div className="m-group">
            <button className="m-cell" onClick={() => (setMore(false), useVault.getState().navigate({ kind: "graph" }))}>
              <span className="m-cell-icon"><Graph size={21} /></span>
              <span className="m-cell-title">Graph</span>
            </button>
            <button
              className="m-cell"
              onClick={async () => {
                setMore(false);
                const p = await useVault.getState().createFolder(folder, "New folder");
                setRenaming(p);
              }}
            >
              <span className="m-cell-icon"><FolderPlus size={21} /></span>
              <span className="m-cell-title">New folder</span>
            </button>
            <button
              className="m-cell"
              onClick={() => {
                setMore(false);
                void pickImport()
                  .then((f) => importFiles(f, folder))
                  .then((ps) => ps.length === 1 && useVault.getState().navigate({ kind: "note", path: ps[0] }));
              }}
            >
              <span className="m-cell-icon"><DownloadSimple size={21} /></span>
              <span className="m-cell-title">Import files</span>
              <span className="m-cell-hint">Markdown, Word, text</span>
            </button>
          </div>
          {templatesNow().length > 0 && (
            <>
              <div className="m-group-label">New from template</div>
              <div className="m-group">
                {templatesNow().map((t) => (
                  <button key={t} className="m-cell" onClick={() => (setMore(false), void newPageFromTemplate(t, folder))}>
                    <span className="m-cell-icon"><Stamp size={21} /></span>
                    <span className="m-cell-title">{templateName(t)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="m-group">
            <button className="m-cell" onClick={() => (setMore(false), void useVault.getState().openInObsidian(folder || undefined))}>
              <span className="m-cell-icon"><ArrowSquareOut size={21} /></span>
              <span className="m-cell-title">Open in Obsidian</span>
            </button>
          </div>
        </Sheet>
      )}
    </Screen>
  );
}

// ---------------------------------------------------------------------------

function InfoSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const notes = useVault((s) => s.notes);
  const backlinks = useVault((s) => s.backlinks[path]);
  const [settings] = useGraphSettings();
  const local = useMemo(() => ({ ...settings, search: "" }), [settings]);
  const note = notes[path];
  const go = (p: string) => {
    onClose();
    useVault.getState().navigate({ kind: "note", path: p });
  };
  return (
    <Sheet title="Page info" onClose={onClose} initial="medium">
      <div className="m-group-label">Local graph</div>
      <div className="m-graph-card">
        <GraphCanvas settings={local} focus={{ path, depth: 1 }} compact />
      </div>
      <div className="m-group-label">Backlinks</div>
      <div className="m-group">
        {!backlinks?.length && <div className="m-cell m-muted">No other pages link here yet.</div>}
        {backlinks?.map((b) => (
          <button key={b} className="m-cell" onClick={() => go(b)}>
            <span className="m-cell-icon"><FileText size={20} /></span>
            <span className="m-cell-title">{b.split("/").pop()!.replace(/\.md$/i, "")}</span>
            <CaretRight size={14} weight="bold" className="m-chevron" />
          </button>
        ))}
      </div>
      {note && headingsOf(note.content).length > 0 && (
        <>
          <div className="m-group-label">Outline</div>
          <div className="m-group m-outline">
            <Outline path={path} onPick={onClose} />
          </div>
        </>
      )}
      <div className="m-group-label">Links on this page</div>
      <div className="m-group">
        {!note?.links.length && <div className="m-cell m-muted">Type [[ in the page to link another page.</div>}
        {note?.links
          .filter((l, i, a) => a.findIndex((x) => (x.resolved ?? x.target) === (l.resolved ?? l.target)) === i)
          .map((l) => (
            <button key={l.resolved ?? l.target} className="m-cell" onClick={() => (onClose(), void useVault.getState().openLink(l.target, path))}>
              <span className="m-cell-icon"><FileText size={20} /></span>
              <span className="m-cell-title" style={l.resolved ? undefined : { color: "var(--unresolved)" }}>
                {(l.resolved ?? l.target).split("/").pop()!.replace(/\.md$/i, "")}
              </span>
              <CaretRight size={14} weight="bold" className="m-chevron" />
            </button>
          ))}
      </div>
      {note && note.tags.length > 0 && (
        <>
          <div className="m-group-label">Tags</div>
          <div className="tag-list" style={{ padding: "0 20px" }}>
            {note.tags.map((t) => (
              <button key={t} className="chip tag" onClick={() => (onClose(), useVault.getState().navigate({ kind: "search", q: `#${t}` }))}>
                #{t}
              </button>
            ))}
          </div>
        </>
      )}
      <div style={{ height: 28 }} />
    </Sheet>
  );
}

export function PageScreen({ path, backLabel }: { path: string; backLabel: string | null }) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [info, setInfo] = useState(false);
  const [more, setMore] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [history, setHistory] = useState(false);
  const title = path.split("/").pop()!.replace(/\.(md|base)$/i, "");
  const scrollRef = useRef<HTMLDivElement>(null);
  return (
    <Screen
      title={title}
      scrollRef={scrollRef}
      backLabel={backLabel}
      largeTitle={false}
      collapseOn=".page-title"
      className="m-page-screen"
      right={
        <button className="m-glass-btn m-glass" aria-label="Page actions" onClick={() => setMore(true)}>
          <DotsThree size={24} weight="bold" />
        </button>
      }
    >
      <NotePage path={path} mobile deferEditor editorOut={setEditor} />
      <BlockDrag editor={editor} scrollRef={scrollRef} />
      <KeyboardToolbar editor={editor} />
      {info && <InfoSheet path={path} onClose={() => setInfo(false)} />}
      {renaming && <RenameSheet path={path} onClose={() => setRenaming(false)} />}
      {history && (
        <Sheet title="Page history" onClose={() => setHistory(false)} detents={["large"]} initial="large">
          <HistoryPanel path={path} onDone={() => setHistory(false)} mobile />
        </Sheet>
      )}
      {more && (
        <Sheet title={title} onClose={() => setMore(false)} detents={["medium", "large"]}>
          <div className="m-quick">
            <button onClick={() => (setMore(false), toggleBookmark(path))} aria-pressed={isBookmarked(path)}>
              <BookmarkSimple size={24} weight={isBookmarked(path) ? "fill" : "regular"} />
              <span>{isBookmarked(path) ? "Saved" : "Bookmark"}</span>
            </button>
            <button onClick={() => (setMore(false), openFind())}>
              <MagnifyingGlass size={24} />
              <span>Find</span>
            </button>
            <button onClick={() => (setMore(false), setInfo(true))}>
              <Info size={24} />
              <span>Links</span>
            </button>
            <button onClick={() => (setMore(false), setHistory(true))}>
              <ClockCounterClockwise size={24} />
              <span>History</span>
            </button>
          </div>
          <div className="m-group">
            <button className="m-cell" onClick={() => (setMore(false), setRenaming(true))}>
              <span className="m-cell-icon"><PencilSimple size={21} /></span>
              <span className="m-cell-title">Rename</span>
            </button>
            <button className="m-cell" onClick={() => (setMore(false), useVault.getState().set({ moving: path }))}>
              <span className="m-cell-icon"><FolderSimpleDashed size={21} /></span>
              <span className="m-cell-title">Move to…</span>
            </button>
            <button className="m-cell" onClick={() => (setMore(false), void useVault.getState().openInObsidian(path))}>
              <span className="m-cell-icon"><ArrowSquareOut size={21} /></span>
              <span className="m-cell-title">Open in Obsidian</span>
            </button>
            <button
              className="m-cell"
              data-danger="true"
              onClick={() => {
                setMore(false);
                useVault.getState().back();
                void useVault.getState().trash(path);
              }}
            >
              <span className="m-cell-icon"><Trash size={21} /></span>
              <span className="m-cell-title">Move to trash</span>
            </button>
          </div>
          {/\.md$/i.test(path) && (
            <>
              <div className="m-group-label">Export as</div>
              <div className="m-group">
                {EXPORTS.map((f) => {
                  const Icon = EXPORT_ICONS[f.id];
                  return (
                    <button key={f.id} className="m-cell" onClick={() => (setMore(false), void exportNote(path, f.id))}>
                      <span className="m-cell-icon"><Icon size={21} /></span>
                      <span className="m-cell-title">{f.label}</span>
                      <span className="m-cell-hint">.{f.id}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </Sheet>
      )}
    </Screen>
  );
}

// ---------------------------------------------------------------------------

export function GraphScreen({ backLabel }: { backLabel: string | null }) {
  const [settings, setSettings] = useGraphSettings();
  const [filters, setFilters] = useState(false);
  return (
    <Screen
      title="Graph"
      backLabel={backLabel}
      largeTitle={false}
      className="m-graph-screen"
      right={
        <button className="m-icon-btn" aria-label="Filters" onClick={() => setFilters(true)}>
          <SlidersHorizontal size={24} />
        </button>
      }
    >
      <div className="m-graph">
        <GraphCanvas settings={settings} />
      </div>
      {filters && (
        <Sheet title="Graph filters" onClose={() => setFilters(false)} initial="medium">
          <div className="graph-controls m-graph-controls">
            <GraphControls settings={settings} setSettings={setSettings} />
          </div>
        </Sheet>
      )}
    </Screen>
  );
}

// ---------------------------------------------------------------------------

export function SearchScreen({ backLabel, initial = "" }: { backLabel: string | null; initial?: string }) {
  const notes = useVault((s) => s.notes);
  const [q, setQ] = useState(initial);
  const hits = useMemo(() => searchNotes(notes, q), [notes, q]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Focus after the push transition so the keyboard doesn't fight the slide.
    const t = setTimeout(() => !initial && input.current?.focus(), 320);
    return () => clearTimeout(t);
  }, []);
  return (
    <Screen title="Search" backLabel={backLabel} className="m-search">
      <div className="m-search-bar">
        <MagnifyingGlass size={17} />
        <input ref={input} type="search" placeholder="Pages, text and #tags" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" />
      </div>
      <div className="m-group">
        {!q && <div className="m-group-label inside">Recent</div>}
        {hits.map((h) => (
          <button key={h.path} className="m-cell m-cell-tall" onClick={() => useVault.getState().navigate({ kind: "note", path: h.path })}>
            <span className="m-cell-icon"><FileText size={20} /></span>
            <span className="m-row-text">
              <span className="m-row-title">{h.title}</span>
              <span className="m-row-sub">
                {h.snippet ? (
                  <>
                    {h.snippet[0]}
                    <mark>{h.snippet[1]}</mark>
                    {h.snippet[2]}
                  </>
                ) : (
                  h.folder || "Vault"
                )}
              </span>
            </span>
          </button>
        ))}
        {q.trim() && !hits.some((h) => h.title.toLowerCase() === q.trim().toLowerCase()) && (
          <button
            className="m-cell"
            onClick={async () => {
              const s = useVault.getState();
              const p = await s.createNote("", q.trim());
              s.navigate({ kind: "note", path: p });
            }}
          >
            <span className="m-cell-icon"><NotePencil size={20} /></span>
            <span className="m-cell-title">New page “{q.trim()}”</span>
          </button>
        )}
      </div>
    </Screen>
  );
}

// ---------------------------------------------------------------------------

export function VaultsScreen() {
  const { items, initial } = useVaultDeck();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const open = async (v: VaultInfo) => {
    setError("");
    try {
      await useVault.getState().openVault(v);
    } catch (e) {
      setError(String(e));
      useVault.getState().set({ loading: false });
    }
  };
  const pick = async () => {
    const path = await backend.pickFolder("Choose your Obsidian vault folder");
    if (path) await open({ id: path, name: path.split(/[\\/]/).pop() ?? path, path });
  };
  const create = async () => {
    if (!name.trim()) return setError("Give the vault a name.");
    try {
      const v = await backend.createVault("", name.trim());
      setCreating(false);
      await open(v);
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="m-stack">
      <div className="m-layer">
        <Screen title="Vaults" backLabel={null}>
          <p className="m-intro">Swipe through your vaults. Pages stay plain Markdown, so Obsidian sees every change.</p>
          {items && (
            <VaultDeck
              items={items}
              initial={initial}
              onOpen={(v) => void open(v)}
              newCard={
                <NewVaultCard
                  creating={false}
                  name=""
                  setName={() => {}}
                  error=""
                  onStart={() => setCreating(true)}
                  onCreate={() => {}}
                  onCancel={() => {}}
                  onOpenFolder={() => void pick()}
                  canOpenFolder={isTauri}
                  createHint=""
                />
              }
            />
          )}
          <p className="m-footnote">
            To use a vault from the Obsidian app, choose Open a vault folder and pick it in Files, for example iCloud Drive, Obsidian, then your vault.
          </p>
          {error && <p className="m-footnote m-error">{error}</p>}
        </Screen>
      </div>
      {creating && (
        <Sheet
          title="New vault"
          onClose={() => setCreating(false)}
          detents={["medium"]}
          headerRight={
            <button className="m-text-btn strong" onClick={() => void create()}>
              Choose location
            </button>
          }
        >
          <div className="m-group">
            <label className="m-field">
              <span>Name</span>
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void create()} />
            </label>
          </div>
          <p className="m-footnote">Next, choose where to put it. Pick the Obsidian folder in iCloud Drive (or On My iPhone) so the Obsidian app sees the new vault too.</p>
        </Sheet>
      )}
    </div>
  );
}

/** Phone "Move to…": the folder list as a sheet. */
export function MoveSheet() {
  const path = useVault((s) => s.moving);
  if (!path) return null;
  const close = () => useVault.getState().set({ moving: null });
  return (
    <Sheet title={`Move “${path.split("/").pop()!.replace(/\.(md|base)$/i, "")}”`} onClose={close} detents={["large"]} initial="large">
      <MoveList path={path} onDone={close} autoFocus={false} />
    </Sheet>
  );
}


export function TasksScreen({ backLabel }: { backLabel: string | null }) {
  return (
    <Screen title="Tasks" backLabel={backLabel} className="m-tasks-screen">
      <TasksView mobile />
      <div className="m-tab-spacer" />
    </Screen>
  );
}

