import { isTemplatePath } from "../lib/vault/templateFolder";
import { BookmarkSimple, CalendarDot, CheckCircle, ClockCounterClockwise, CornersOut, FilePdf, Hash, DownloadSimple, FolderSimpleDashed, Stamp } from "@phosphor-icons/react";
import { isBookmarked, toggleBookmark } from "../lib/vault/bookmarks";
import { newPageFromTemplate, openDailyNote, templateName, templatesNow } from "../lib/vault/daily";
import { EXPORTS, exportNote, importFiles, pickImport } from "../lib/exchange/io";
import { currentFolder } from "../lib/prefs";
import { EXPORT_ICONS, printPage } from "./ExportMenu";
import { openFromEvent } from "../lib/vault/tabs";
import { openHistory } from "./HistoryDialog";
import { toggleFocus } from "./PageStats";
import { Database, FilePlus, FileText, Graph, MagnifyingGlass } from "@phosphor-icons/react";
import { useLayoutEffect, useMemo, useRef, useState, type JSX } from "react";
import { splitFrontmatter } from "../lib/markdown/note";
import { type View, useVault } from "../lib/vault/store";
import { play } from "../lib/skins/registry";
import { Dialog } from "./ui/Dialog";
import { openTemplatePicker } from "./TemplatePicker";

type Result = {
  key: string;
  title: string;
  sub?: string;
  snippet?: [string, string, string];
  icon: JSX.Element;
  run: () => void;
  /** Fills the search box instead of closing (picking a tag). */
  refine?: string;
  /** A page result: ⌘↵ opens it in a new tab, ⌥⌘↵ to the side. */
  view?: View;
};

let pendingQuery = "";
/** Opens ⌘K already searching for something. */
export function openPalette(query = "") {
  pendingQuery = query;
  useVault.getState().set({ paletteOpen: true });
}
/** Lists the pages with a tag (⌘K, searching "#tag"). */
export const openTag = (tag: string) => openPalette(`#${tag}`);

function findSnippet(text: string, q: string): [string, string, string] | undefined {
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return undefined;
  const start = Math.max(0, i - 40);
  return [(start ? "…" : "") + text.slice(start, i), text.slice(i, i + q.length), text.slice(i + q.length, i + q.length + 80)];
}

/** ⌘K: jump to any page, search inside pages, or create one. */
export function CommandPalette() {
  const notes = useVault((s) => s.notes);
  const [q, setQ] = useState(() => {
    const p = pendingQuery;
    pendingQuery = "";
    return p;
  });
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const close = () => useVault.getState().set({ paletteOpen: false });

  const results = useMemo<Result[]>(() => {
    const s = useVault.getState();
    // "#" browses tags; "#tag" lists the pages that have it (and its nested tags).
    const tagMatch = q.trim().match(/^#([^\s#]*)$/);
    if (tagMatch) {
      const want = tagMatch[1].toLowerCase();
      const counts = new Map<string, number>();
      for (const n of Object.values(notes)) for (const t of n.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
      const exact = [...counts.keys()].find((t) => t.toLowerCase() === want);
      if (exact) {
        return Object.values(notes)
          .filter((n) => n.tags.some((t) => t.toLowerCase() === want || t.toLowerCase().startsWith(want + "/")))
          .sort((a, b) => b.mtime - a.mtime)
          .map((n) => ({
            key: n.path,
            title: n.path.split("/").pop()!.replace(/\.md$/i, ""),
            sub: n.path.includes("/") ? n.path.slice(0, n.path.lastIndexOf("/")) : undefined,
            icon: <FileText size={18} />,
            run: () => s.navigate({ kind: "note", path: n.path }),
            view: { kind: "note", path: n.path } as View,
          }));
      }
      return [...counts.entries()]
        .filter(([t]) => t.toLowerCase().includes(want))
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([t, c]) => ({ key: `#${t}`, title: `#${t}`, sub: `${c} page${c === 1 ? "" : "s"}`, icon: <Hash size={18} />, run: () => {}, refine: `#${t}` }));
    }
    const query = q.trim().toLowerCase();
    const all = Object.values(notes).filter((n) => !isTemplatePath(n.path));
    const scored = all
      .map((n) => {
        const name = n.path.split("/").pop()!.replace(/\.(md|base)$/i, "");
        const lower = name.toLowerCase();
        let score = -1;
        let snip: Result["snippet"];
        if (!query) score = 10 - Math.min(9, (Date.now() - n.mtime) / 864e5);
        else if (lower === query) score = 100;
        else if (lower.startsWith(query)) score = 80;
        else if (lower.includes(query)) score = 60;
        else {
          const body = splitFrontmatter(n.content).body.replace(/\s+/g, " ");
          snip = findSnippet(body, query);
          if (snip) score = 20;
        }
        return { n, name, score, snip };
      })
      .filter((x) => x.score >= 0)
      .sort((a, b) => b.score - a.score || b.n.mtime - a.n.mtime)
      .slice(0, 40);
    const out: Result[] = scored.map(({ n, name, snip }) => ({
      key: n.path,
      title: name,
      sub: n.path.includes("/") ? n.path.slice(0, n.path.lastIndexOf("/")) : undefined,
      snippet: snip,
      icon: /\.base$/i.test(n.path) ? <Database size={18} /> : <FileText size={18} />,
      run: () => s.navigate({ kind: "note", path: n.path }),
      view: { kind: "note", path: n.path } as View,
    }));
    if (query && !scored.some((x) => x.name.toLowerCase() === query)) {
      out.push({
        key: "create",
        title: `New page “${q.trim()}”`,
        icon: <FilePlus size={18} />,
        run: async () => {
          const p = await s.createNote("", q.trim());
          s.navigate({ kind: "note", path: p });
        },
      });
    }
    if (!query || "graph".startsWith(query)) {
      out.push({ key: "graph", title: "Open graph view", icon: <Graph size={18} />, run: () => s.navigate({ kind: "graph" }) });
    }
    const here = currentFolder(s.view.kind === "note" ? s.view.path : undefined);
    const commands: Result[] = [
      { key: "today", title: "Open today’s note", sub: "⌘D", icon: <CalendarDot size={18} />, run: () => void openDailyNote() },
      { key: "focus", title: "Focus mode", sub: "⌘⇧F", icon: <CornersOut size={18} />, run: toggleFocus },
      { key: "tasks", title: "Open tasks", sub: "⌘L", icon: <CheckCircle size={18} />, run: () => s.navigate({ kind: "tasks" }) },
      { key: "templates", title: "Manage templates", icon: <Stamp size={18} />, run: () => s.navigate({ kind: "templates" }) },
      { key: "from-template", title: "New page from template…", sub: "⇧⌘N", icon: <Stamp size={18} />, run: () => openTemplatePicker() },
      ...templatesNow().map((t) => ({
        key: `tpl-${t}`,
        title: `New page from template “${templateName(t)}”`,
        icon: <Stamp size={18} />,
        run: () => void newPageFromTemplate(t, here),
      })),
      {
        key: "import",
        title: "Import files…",
        sub: "Markdown, Word or plain text",
        icon: <DownloadSimple size={18} />,
        run: async () => {
          const ps = await importFiles(await pickImport(), currentFolder(s.view.kind === "note" ? s.view.path : undefined));
          if (ps.length === 1) s.navigate({ kind: "note", path: ps[0] });
        },
      },
    ];
    if (s.view.kind === "note") {
      const path = s.view.path;
      commands.push({ key: "move", title: "Move page to…", sub: "⌘⇧M", icon: <FolderSimpleDashed size={18} />, run: () => s.set({ moving: path }) });
      commands.push({ key: "history", title: "Page history…", icon: <ClockCounterClockwise size={18} />, run: () => openHistory(path) });
      commands.push({ key: "print", title: "Print or save page as PDF", sub: "⌘P", icon: <FilePdf size={18} />, run: () => void printPage() });
      commands.push({
        key: "bookmark",
        title: isBookmarked(path) ? "Remove bookmark" : "Bookmark this page",
        icon: <BookmarkSimple size={18} />,
        run: () => toggleBookmark(path),
      });
    }
    if (s.view.kind === "note" && /\.md$/i.test(s.view.path)) {
      const path = s.view.path;
      for (const f of EXPORTS) {
        const Icon = EXPORT_ICONS[f.id];
        commands.push({ key: `export-${f.id}`, title: `Export page as ${f.label}`, sub: f.hint, icon: <Icon size={18} />, run: () => void exportNote(path, f.id) });
      }
    }
    if (query) out.push(...commands.filter((c) => c.title.toLowerCase().includes(query)));
    return out;
  }, [q, notes]);

  useLayoutEffect(() => setSel(0), [q]);
  useLayoutEffect(() => {
    if (listRef.current) void play("listIn", [...listRef.current.children].slice(0, 12) as HTMLElement[]);
  }, []);
  useLayoutEffect(() => {
    listRef.current?.querySelector('[data-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const choose = (r: Result | undefined, e?: { metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean }) => {
    if (!r) return;
    if (r.refine !== undefined) return setQ(r.refine);
    close();
    if (r.view && e && (e.metaKey || e.ctrlKey)) return openFromEvent(r.view, e);
    r.run();
  };

  return (
    <Dialog onClose={close} label="Search pages">
      <div className="palette-input">
        <MagnifyingGlass size={18} />
        <input
          autoFocus
          placeholder="Search pages, #tags, or create one"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") (e.preventDefault(), setSel((i) => Math.min(results.length - 1, i + 1)));
            if (e.key === "ArrowUp") (e.preventDefault(), setSel((i) => Math.max(0, i - 1)));
            if (e.key === "Enter") (e.preventDefault(), choose(results[sel], e));
          }}
          aria-label="Search pages"
        />
      </div>
      <div className="palette-results" ref={listRef} role="listbox">
        {!q && <div className="menu-group-label">Recent</div>}
        {results.map((r, i) => (
          <button key={r.key} className="menu-item" data-selected={i === sel} onMouseMove={() => setSel(i)} onClick={(e) => choose(r, e)} role="option" aria-selected={i === sel}>
            <span className="icon">{r.icon}</span>
            <span className="title">
              {r.title}
              {r.snippet && (
                <span className="palette-snippet">
                  {r.snippet[0]}
                  <mark>{r.snippet[1]}</mark>
                  {r.snippet[2]}
                </span>
              )}
            </span>
            {r.sub && <span className="sub">{r.sub}</span>}
          </button>
        ))}
        {results.length === 0 && <div className="menu-empty">No pages match.</div>}
      </div>
    </Dialog>
  );
}
