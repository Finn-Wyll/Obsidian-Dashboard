import { CaretRight, FileText, Plus } from "@phosphor-icons/react";
import { animate } from "animejs";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { play, prefersReducedMotion } from "../lib/skins/registry";
import { appendToDaily, templatesNow } from "../lib/vault/daily";
import { formatDate } from "../lib/vault/periodic";
import { useVault } from "../lib/vault/store";
import { bucketOf, tasksOf, taskLabel, toggleTaskIn, type Bucket, type Task } from "../lib/vault/tasks";

const GROUPS: { id: Bucket; title: string }[] = [
  { id: "overdue", title: "Overdue" },
  { id: "today", title: "Today" },
  { id: "week", title: "Next 7 days" },
  { id: "later", title: "Later" },
  { id: "none", title: "No date" },
];

const keyOf = (t: Task) => `${t.path}:${t.line}:${taskLabel(t.text)}`;

/** Shows links as their text: [[Page|alias]] → alias, [x](url) → x. */
const plain = (s: string) =>
  s
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, (_, t: string) => t.split("#")[0].split("/").pop()!)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|==|~~|`)/g, "");

function dueLabel(date: string, today: Date) {
  const d = new Date(`${date}T00:00:00`);
  const days = Math.round((d.getTime() - new Date(formatDate(today, "YYYY-MM-DD") + "T00:00:00").getTime()) / 864e5);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days < 0) return `${-days} days ago`;
  if (days < 7) return formatDate(d, "dddd");
  return formatDate(d, d.getFullYear() === today.getFullYear() ? "ddd D MMM" : "D MMM YYYY");
}

/** Opens the page and flashes the task in it. */
export function revealTask(t: Task) {
  useVault.getState().navigate({ kind: "note", path: t.path });
  const label = plain(taskLabel(t.text)).slice(0, 40);
  let tries = 0;
  const find = () => {
    const el = [...document.querySelectorAll<HTMLElement>('.note-editor [data-content-type="checkListItem"]')].find((e) =>
      (e.textContent ?? "").includes(label),
    );
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.animate?.([{ backgroundColor: "var(--accent-soft)" }, { backgroundColor: "transparent" }], { duration: 1600, easing: "ease-out" });
    } else if (tries++ < 20) setTimeout(find, 80);
  };
  setTimeout(find, 120);
}

export function TasksView({ mobile = false }: { mobile?: boolean }) {
  const notes = useVault((s) => s.notes);
  const [showDone, setShowDone] = useState(false);
  const [draft, setDraft] = useState("");
  // Ticked tasks stay where they were for a moment, so the tick can be seen (and undone).
  const [settling, setSettling] = useState<Record<string, Bucket>>({});
  const list = useRef<HTMLDivElement>(null);
  const today = useMemo(() => new Date(), []);

  const tasks = useMemo(() => vaultTasks(notes), [notes]);

  const grouped = useMemo(() => {
    const g: Record<Bucket, Task[]> = { overdue: [], today: [], week: [], later: [], none: [], done: [] };
    for (const t of tasks) g[settling[keyOf(t)] ?? bucketOf(t, today)].push(t);
    const byDate = (a: Task, b: Task) =>
      (a.due ?? a.scheduled ?? "9999").localeCompare(b.due ?? b.scheduled ?? "9999") || b.priority - a.priority || a.path.localeCompare(b.path) || a.line - b.line;
    for (const k of Object.keys(g) as Bucket[]) g[k].sort(byDate);
    g.done.sort((a, b) => (b.doneOn ?? "").localeCompare(a.doneOn ?? "") || b.line - a.line);
    return g;
  }, [tasks, settling, today]);

  const open = tasks.filter((t) => !t.done).length;
  const due = grouped.overdue.length + grouped.today.length;

  useLayoutEffect(() => {
    if (list.current) void play("listIn", [...list.current.querySelectorAll<HTMLElement>(".task-row")].slice(0, 16));
  }, []);

  const toggle = async (t: Task, e: React.MouseEvent<HTMLButtonElement>) => {
    const s = useVault.getState();
    const content = s.notes[t.path]?.content;
    if (content === undefined) return;
    const next = toggleTaskIn(content, t);
    if (next === null) return s.toast({ message: "That task changed; showing the latest version.", tone: "error" });
    const k = keyOf(t);
    const from = bucketOf(t, today);
    if (!prefersReducedMotion()) animate(e.currentTarget, { scale: [0.8, 1.12, 1], duration: 360, ease: "outBack" });
    // The key ignores the ✅ date, so the row keeps its place while it settles.
    setSettling((m) => ({ ...m, [k]: from }));
    await s.saveNote(t.path, next);
    setTimeout(
      () =>
        setSettling((m) => {
          const { [k]: _, ...rest } = m;
          return rest;
        }),
      1300,
    );
  };

  const add = async () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    await appendToDaily(`- [ ] ${text}`);
  };

  const row = (t: Task) => {
    const date = t.due ?? t.scheduled;
    const overdue = !t.done && date !== undefined && date < formatDate(today, "YYYY-MM-DD");
    return (
      <div key={keyOf(t)} className="task-row" data-done={t.done} data-priority={t.priority}>
        <button className="task-check" role="checkbox" aria-checked={t.done} aria-label={t.done ? "Mark as not done" : "Mark as done"} onClick={(e) => void toggle(t, e)}>
          <svg viewBox="0 0 16 16" aria-hidden>
            <path d="M3.5 8.5l3 3 6-7" />
          </svg>
        </button>
        <button className="task-main" onClick={() => revealTask(t)}>
          <span className="task-text">{plain(taskLabel(t.text)) || "Untitled task"}</span>
          <span className="task-meta">
            {date && (
              <span className="task-due" data-overdue={overdue}>
                {t.due ? "" : "Scheduled "}
                {dueLabel(date, today)}
              </span>
            )}
            {t.priority === 3 && <span className="task-flag">High</span>}
            <span className="task-page">
              <FileText size={12} /> {t.path.split("/").pop()!.replace(/\.md$/i, "")}
            </span>
          </span>
        </button>
      </div>
    );
  };

  return (
    <div className="tasks-view" data-mobile={mobile}>
      {!mobile && (
        <header className="tasks-head">
          <h1>Tasks</h1>
          <p>
            {open ? `${open} open` : "Nothing open"}
            {due > 0 && ` · ${due} due`}
          </p>
        </header>
      )}
      <form
        className="task-add"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Plus size={16} weight="bold" />
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a task to today’s note" aria-label="New task" />
      </form>
      <div ref={list}>
        {GROUPS.map((g) =>
          grouped[g.id].length ? (
            <section key={g.id} className="task-group" data-group={g.id}>
              <h2>
                {g.title} <span>{grouped[g.id].length}</span>
              </h2>
              <div className="task-list">{grouped[g.id].map(row)}</div>
            </section>
          ) : null,
        )}
        {!open && (
          <div className="tasks-empty">
            <p>No open tasks. Type <kbd>/</kbd> then “To-do” in any page, or add one above.</p>
          </div>
        )}
        {grouped.done.length > 0 && (
          <section className="task-group" data-group="done">
            <button className="task-done-toggle" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>
              <CaretRight size={12} weight="bold" data-open={showDone} /> Completed <span>{grouped.done.length}</span>
            </button>
            {showDone && <div className="task-list">{grouped.done.slice(0, 50).map(row)}</div>}
          </section>
        )}
      </div>
    </div>
  );
}

/** Real tasks in the vault: not blank ones, and nothing inside the Templates folder. */
export function vaultTasks(notes: Record<string, { path: string; content: string }>): Task[] {
  const templates = new Set(templatesNow());
  return Object.values(notes)
    .filter((n) => /\.md$/i.test(n.path) && n.content.includes("[") && !templates.has(n.path))
    .flatMap((n) => tasksOf(n.path, n.content))
    .filter((t) => taskLabel(t.text).length > 0);
}

/** Open tasks that are due today or overdue (for badges). */
export function useDueCount() {
  const notes = useVault((s) => s.notes);
  return useMemo(() => {
    const today = new Date();
    let n = 0;
    for (const t of vaultTasks(notes)) {
      const b = bucketOf(t, today);
      if (b === "overdue" || b === "today") n++;
    }
    return n;
  }, [notes]);
}
