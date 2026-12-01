// The Today tab: the place to start the day. Jot something down, open today's
// note, tick off what's due, and jump back into recent pages.
import { ArrowRight, BookmarkSimple, CaretDown, CaretRight, CheckSquare, NotePencil, Plus, SunHorizon } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { splitFrontmatter } from "../lib/markdown/note";
import { bookmarkedPaths, useBookmarks } from "../lib/vault/bookmarks";
import { captureLines } from "../lib/vault/capture";
import { appendToDaily, dailyNotePath, openDailyNote } from "../lib/vault/daily";
import { formatDate } from "../lib/vault/periodic";
import { useVault } from "../lib/vault/store";
import { bucketOf, taskLabel, tasksOf, toggleTaskIn, type Task } from "../lib/vault/tasks";
import { templatesNow } from "../lib/vault/daily";
import { Screen } from "./Screen";
import { selectTab } from "./tabs";
import { VaultMenu } from "./VaultMenu";
import { tick } from "./physics";

const nameOf = (p: string) => p.split("/").pop()!.replace(/\.(md|base)$/i, "");

/** A few readable lines of a page, without Markdown symbols. */
export function excerpt(content: string, max = 160) {
  return splitFrontmatter(content)
    .body.replace(/^>\s*\[![^\]]+\][+-]?\s*/gm, "")
    .replace(/!?\[\[([^\]|]+)(\|([^\]]+))?\]\]/g, (_, a: string, __, b?: string) => b ?? a.split("/").pop()!)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, "")
    .replace(/[#>*_`=~|]|^\s*[-+]\s(\[.\]\s)?|^\s*\d+[.)]\s/gm, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** The first lines of real content (no headings or empty to-dos), one per line. */
function contentLines(content: string, max = 4) {
  const out: string[] = [];
  for (const raw of splitFrontmatter(content).body.split("\n")) {
    if (/^\s*#{1,6}\s/.test(raw) || /^\s*([-*+]|\d+[.)])\s+(\[.\]\s*)?$/.test(raw) || /^\s*>\s*\[!/.test(raw)) continue;
    const line = excerpt(raw, 120);
    if (line) out.push(/^\s*[-*+]\s+\[[xX]\]/.test(raw) ? `✓ ${line}` : line);
    if (out.length >= max) break;
  }
  return out.join("\n");
}

export function ago(ms: number) {
  const d = (Date.now() - ms) / 1000;
  if (d < 60) return "Just now";
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  if (d < 172800) return "Yesterday";
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const open = (path: string) => useVault.getState().navigate({ kind: "note", path });

function Jot() {
  const [text, setText] = useState("");
  const [task, setTask] = useState(false);
  const [sent, setSent] = useState(false);
  const save = async () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    tick();
    await appendToDaily(captureLines(t, task));
    setSent(true);
    setTimeout(() => setSent(false), 1400);
  };
  return (
    <form
      className="t-jot"
      data-sent={sent}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <NotePencil size={22} className="t-jot-icon" />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={sent ? "Added to today’s note" : task ? "New task for today" : "Jot something down"}
        enterKeyHint="done"
        aria-label="Quick note"
      />
      <button type="button" className="t-jot-task" aria-pressed={task} aria-label="As a to-do" onClick={() => setTask((v) => !v)}>
        <CheckSquare size={23} weight={task ? "fill" : "regular"} />
      </button>
    </form>
  );
}

function TodayNote() {
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => {
    void dailyNotePath().then(setPath);
  }, []);
  // Only this note's text, so typing elsewhere doesn't redraw the card.
  const content = useVault((s) => (path ? s.notes[path]?.content : undefined));
  const exists = content !== undefined;
  const text = useMemo(() => (content ? contentLines(content) : ""), [content]);
  const hasTemplate = templatesNow().length > 0;
  return (
    <button className="t-card t-daily" onClick={() => void openDailyNote()}>
      <span className="t-daily-head">
        <SunHorizon size={20} weight="fill" />
        <span>{exists ? "Today’s note" : "Start today’s note"}</span>
        <CaretRight size={15} weight="bold" className="t-chevron" />
      </span>
      {exists ? (
        <span className="t-daily-body" data-empty={!text}>
          {text || "Empty so far. Tap to start writing."}
        </span>
      ) : (
        <span className="t-daily-body" data-empty>
          A fresh page for {formatDate(new Date(), "dddd")}
          {hasTemplate ? ", from your daily template." : "."}
        </span>
      )}
    </button>
  );
}

function Due() {
  // Re-render only when some page's to-dos change.
  const sig = useVault((s) => {
    let out = "";
    for (const n of Object.values(s.notes)) if (n.content.includes("[ ]")) out += n.path + ":" + n.mtime + ";";
    return out;
  });
  const tasks = useMemo(() => {
    const notes = useVault.getState().notes;
    const now = new Date();
    return Object.values(notes)
      .filter((n) => /\.md$/i.test(n.path) && !n.path.toLowerCase().startsWith("templates/"))
      .flatMap((n) => tasksOf(n.path, n.content))
      .filter((t) => taskLabel(t.text) && ["overdue", "today"].includes(bucketOf(t, now)));
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const [done, setDone] = useState<Record<string, boolean>>({});
  if (!tasks.length) return null;
  const toggle = async (t: Task) => {
    const s = useVault.getState();
    const next = toggleTaskIn(s.notes[t.path]?.content ?? "", t);
    if (next === null) return;
    tick();
    setDone((d) => ({ ...d, [t.path + t.line]: true }));
    setTimeout(() => void s.saveNote(t.path, next), 650);
  };
  return (
    <section className="t-section">
      <header className="t-section-head">
        <h2>Due today</h2>
        <button className="t-link" onClick={() => selectTab("tasks")}>
          All tasks <ArrowRight size={14} weight="bold" />
        </button>
      </header>
      <div className="t-card t-due">
        {tasks.slice(0, 5).map((t) => {
          const k = t.path + t.line;
          const overdue = bucketOf(t, new Date()) === "overdue";
          return (
            <div key={k} className="t-due-row" data-done={!!done[k]}>
              <button className="t-check" role="checkbox" aria-checked={!!done[k]} aria-label="Mark as done" onClick={() => void toggle(t)}>
                <svg viewBox="0 0 16 16" aria-hidden>
                  <path d="M3.5 8.5l3 3 6-7" />
                </svg>
              </button>
              <button className="t-due-text" onClick={() => open(t.path)}>
                <span>{taskLabel(t.text).replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, a, b) => b || a)}</span>
                <small data-overdue={overdue}>
                  {overdue ? `Overdue · ${nameOf(t.path)}` : nameOf(t.path)}
                </small>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Recent() {
  const recent = useBookmarks((b) => b.recent);
  const files = useVault((s) => s.files);
  const paths = useMemo(() => {
    const have = new Set(files.filter((f) => f.kind === "file").map((f) => f.path));
    const list = recent.filter((p) => have.has(p) && /\.md$/i.test(p));
    // New vaults: fall back to the most recently edited pages.
    if (list.length < 3)
      for (const f of [...files].filter((f) => f.kind === "file" && /\.md$/i.test(f.path)).sort((a, b) => b.mtime - a.mtime))
        if (!list.includes(f.path) && !f.path.toLowerCase().startsWith("templates/")) list.push(f.path);
    return list.slice(0, 8);
  }, [recent, files]);
  const sig = useVault((s) => paths.map((p) => s.notes[p]?.mtime ?? 0).join());
  const cards = useMemo(() => {
    const notes = useVault.getState().notes;
    return paths.map((p) => ({ path: p, text: excerpt(notes[p]?.content ?? "", 110), mtime: notes[p]?.mtime ?? 0 }));
  }, [paths, sig]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!cards.length) return null;
  return (
    <section className="t-section">
      <header className="t-section-head">
        <h2>Jump back in</h2>
      </header>
      <div className="t-rail" role="list">
        {cards.map((c) => (
          <button key={c.path} role="listitem" className="t-card t-rail-card" onClick={() => open(c.path)}>
            <span className="t-rail-title">{nameOf(c.path)}</span>
            <span className="t-rail-text">{c.text || "Empty page"}</span>
            <span className="t-rail-date">{ago(c.mtime)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Bookmarks() {
  const items = useBookmarks((b) => b.items);
  const files = useVault((s) => s.files);
  const have = useMemo(() => new Set(files.filter((f) => f.kind === "file").map((f) => f.path)), [files]);
  const marks = bookmarkedPaths(items).filter((p) => have.has(p));
  if (!marks.length) return null;
  return (
    <section className="t-section">
      <header className="t-section-head">
        <h2>Bookmarks</h2>
      </header>
      <div className="t-card t-list">
        {marks.map((p) => (
          <button key={p} className="t-list-row" onClick={() => open(p)}>
            <BookmarkSimple size={19} weight="fill" className="t-list-icon" />
            <span>{nameOf(p)}</span>
            <CaretRight size={14} weight="bold" className="t-chevron" />
          </button>
        ))}
      </div>
    </section>
  );
}

export function TodayScreen() {
  const vault = useVault((s) => s.vault)!;
  const [menu, setMenu] = useState(false);
  const newPage = async () => {
    const s = useVault.getState();
    s.navigate({ kind: "note", path: await s.createNote("", "Untitled") });
  };
  return (
    <Screen
      title="Today"
      backLabel={null}
      className="m-today"
      left={
        <button className="m-vault-btn m-glass" onClick={() => setMenu(true)} aria-label={`${vault.name}, switch vault`}>
          <span className="m-vault-mono">{vault.name.slice(0, 1).toUpperCase()}</span>
          <span className="m-vault-name">{vault.name}</span>
          <CaretDown size={12} weight="bold" />
        </button>
      }
      right={
        <button className="m-glass-btn m-glass" aria-label="New page" onClick={() => void newPage()}>
          <Plus size={22} weight="bold" />
        </button>
      }
    >
      <p className="t-date">{formatDate(new Date(), "dddd D MMMM")}</p>
      <Jot />
      <TodayNote />
      <Due />
      <Recent />
      <Bookmarks />
      <div className="m-tab-spacer" />
      {menu && <VaultMenu onClose={() => setMenu(false)} />}
    </Screen>
  );
}
