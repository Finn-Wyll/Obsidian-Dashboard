// To-dos across the vault: every "- [ ]" line, with the dates and priorities
// the Obsidian Tasks plugin writes (📅 due, ⏳ scheduled, 🛫 start, ✅ done,
// ⏫ 🔼 🔽 priority) and Dataview's [due:: 2026-12-01], so lists made in
// Obsidian show up here with their dates.
import { splitFrontmatter } from "../markdown/note";
import { formatDate } from "./periodic";

export type Task = {
  path: string;
  /** Line index in the whole file (frontmatter included). */
  line: number;
  raw: string;
  text: string;
  done: boolean;
  due?: string;
  scheduled?: string;
  doneOn?: string;
  priority: 0 | 1 | 2 | 3; // 3 high, 2 medium, 0 none, 1 low
  indent: number;
};

const TASK = /^(\s*)([-*+]|\d+[.)])\s+\[(.)\]\s+(.*)$/;
const DATE = "(\\d{4}-\\d{2}-\\d{2})";

function pick(text: string, emoji: string, field: string) {
  return text.match(new RegExp(`${emoji}\\uFE0F?\\s*${DATE}`))?.[1] ?? text.match(new RegExp(`\\[${field}::\\s*${DATE}\\]`))?.[1];
}

/** Text without the date and priority markers. */
export function taskLabel(text: string) {
  return text
    .replace(/(📅|⏳|🛫|✅|➕)️?\s*\d{4}-\d{2}-\d{2}/g, "")
    .replace(/\[(due|scheduled|start|completion|created)::\s*[^\]]*\]/g, "")
    .replace(/[⏫🔼🔽🔺⏬]️?/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const cache = new Map<string, { content: string; tasks: Task[] }>();
/** Tasks in a page, re-parsed only when that page's text changes. */
export function tasksOf(path: string, content: string): Task[] {
  const hit = cache.get(path);
  if (hit && hit.content === content) return hit.tasks;
  const tasks = content.includes("[") ? parseTasks(path, content) : [];
  cache.set(path, { content, tasks });
  return tasks;
}

export function parseTasks(path: string, content: string): Task[] {
  const { raw } = splitFrontmatter(content);
  const lines = content.split("\n");
  const offset = raw ? raw.split("\n").length + 2 - 1 : 0;
  const out: Task[] = [];
  let fence: string | null = null;
  lines.forEach((l, i) => {
    if (i < offset) return;
    const f = l.match(/^\s*(```|~~~)/);
    if (f) fence = fence === f[1] ? null : (fence ?? f[1]);
    if (fence) return;
    const m = l.replace(/^(\s*>\s?)+/, (q) => " ".repeat(q.length)).match(TASK);
    if (!m) return;
    const status = m[3];
    if (status === "-") return; // cancelled
    const text = m[4];
    const priority = /⏫|🔺/.test(text) ? 3 : /🔼/.test(text) ? 2 : /🔽|⏬/.test(text) ? 1 : 0;
    out.push({
      path,
      line: i,
      raw: l,
      text,
      done: status.toLowerCase() === "x",
      due: pick(text, "📅", "due"),
      scheduled: pick(text, "⏳", "scheduled"),
      doneOn: pick(text, "✅", "completion"),
      priority,
      indent: m[1].length,
    });
  });
  return out;
}

/** The file with one task's checkbox flipped. Adds or removes the ✅ date when the list uses Tasks dates. */
export function toggleTaskIn(content: string, task: Task, today = new Date()): string | null {
  const lines = content.split("\n");
  const line = lines[task.line];
  if (line !== task.raw) return null; // changed since we read it
  let next = line.replace(/\[(.)\]/, task.done ? "[ ]" : "[x]");
  const usesTasks = /(📅|⏳|🛫|✅)️?\s*\d{4}-\d{2}-\d{2}/.test(line);
  if (task.done) next = next.replace(/\s*✅️?\s*\d{4}-\d{2}-\d{2}/, "");
  else if (usesTasks) next = `${next.replace(/\s+$/, "")} ✅ ${formatDate(today, "YYYY-MM-DD")}`;
  lines[task.line] = next;
  return lines.join("\n");
}

export type Bucket = "overdue" | "today" | "week" | "later" | "none" | "done";

export function bucketOf(t: Task, today = new Date()): Bucket {
  if (t.done) return "done";
  const date = t.due ?? t.scheduled;
  if (!date) return "none";
  const d0 = formatDate(today, "YYYY-MM-DD");
  if (date < d0) return "overdue";
  if (date === d0) return "today";
  const week = new Date(today);
  week.setDate(week.getDate() + 7);
  return date <= formatDate(week, "YYYY-MM-DD") ? "week" : "later";
}
