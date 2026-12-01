// The engine API the native iPhone app calls (window.inkwell.call). Every
// answer is plain JSON. It runs the same vault code as the Mac app, so saving,
// link rewriting, tasks, daily notes, templates and bookmarks behave the same.
import { isTemplatePath } from "../lib/vault/templateFolder";
import { create } from "zustand";
import { countWords } from "../components/PageStats";
import { headingsOf, scrollToHeading } from "../components/Outline";
import { openFind } from "../components/FindBar";
import { vaultTasks } from "../components/TasksView";
import { exportNote, importFiles, type ExportFormat } from "../lib/exchange/io";
import { splitFrontmatter } from "../lib/markdown/note";
import { prefs, usePrefs, type Prefs } from "../lib/prefs";
import { allSkins, activeSkin, effectiveScheme, useSkin } from "../lib/skins/registry";
import { bookmarkedPaths, isBookmarked, toggleBookmark, useBookmarks } from "../lib/vault/bookmarks";
import { captureLines } from "../lib/vault/capture";
import { appendToDaily, dailyNotePath, ensureDailyNote, newPageFromTemplate, templateName, templatesNow } from "../lib/vault/daily";
import { listVersions, restoreVersion } from "../lib/vault/history";
import { formatDate } from "../lib/vault/periodic";
import { searchNotes } from "../lib/vault/search";
import { useVault, vaultStats } from "../lib/vault/store";
import { columnsFor, describeSource, pagesFor, type Layout, type Source } from "../lib/bases/builder";
import { createDatabase } from "../lib/bases/actions";
import { propertyIndex } from "../lib/vault/query";
import {
  createTemplate,
  getTemplateSettings,
  installStarter,
  missingStarters,
  PLACEHOLDERS,
  previewFormat,
  saveTemplateSettings,
  STARTERS,
  templateList,
  type TemplateSettings,
} from "../lib/vault/templates";
import { bucketOf, taskLabel, toggleTaskIn, type Task } from "../lib/vault/tasks";

/** The active skin's design tokens, so the native screens can wear the skin too. */
function themeTokens() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string) => cs.getPropertyValue(name).trim();
  return {
    bg: v("--bg"),
    elevated: v("--bg-elevated"),
    subtle: v("--bg-subtle"),
    text: v("--text"),
    text2: v("--text-2"),
    text3: v("--text-3"),
    border: v("--border"),
    borderStrong: v("--border-strong"),
    accent: v("--accent"),
    accentText: v("--accent-text"),
    accentSoft: v("--accent-soft"),
    active: v("--bg-active"),
    tagText: v("--tag-text"),
    fontUi: v("--font-ui"),
    fontDisplay: v("--font-display"),
    radius: parseFloat(v("--r-lg")) || 0,
  };
}

/** What the engine page shows: nothing, a page (the editor), or the graph. */
export const useShown = create<{ mode: "blank" | "page" | "graph"; path: string; seq: number }>(() => ({ mode: "blank", path: "", seq: 0 }));

const nameOf = (p: string) => p.split("/").pop()!.replace(/\.(md|base|canvas)$/i, "");
const parentOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const VISIBLE = /\.(md|base)$/i;

/** A few readable words from a page: no frontmatter, Markdown symbols or link syntax. */
function excerpt(content: string, max = 140) {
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

/** The first lines of real content, one per line (Today's note card). */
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

const plainLinks = (s: string) =>
  s
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, (_, t: string) => t.split("#")[0].split("/").pop()!)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|==|~~|`)/g, "");

function dueLabel(date: string) {
  const today = new Date(formatDate(new Date(), "YYYY-MM-DD") + "T00:00:00");
  const d = new Date(`${date}T00:00:00`);
  const days = Math.round((d.getTime() - today.getTime()) / 864e5);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days < 0) return `${-days} days ago`;
  if (days < 7) return formatDate(d, "dddd");
  return formatDate(d, d.getFullYear() === today.getFullYear() ? "ddd D MMM" : "D MMM YYYY");
}

function taskJson(t: Task) {
  const now = new Date();
  const date = t.due ?? t.scheduled;
  return {
    id: `${t.path}:${t.line}`,
    path: t.path,
    line: t.line,
    raw: t.raw,
    text: plainLinks(taskLabel(t.text)),
    page: nameOf(t.path),
    done: t.done,
    priority: t.priority,
    due: date ? (t.due ? "" : "Scheduled ") + dueLabel(date) : null,
    overdue: !t.done && bucketOf(t, now) === "overdue",
  };
}

const s = () => useVault.getState();
/** Resolves once the skin controller has applied a change (two frames). */
// Timers, not animation frames: while a native screen covers the editor the
// web view isn't on screen, and WebKit doesn't run animation frames then.
const painted = () => new Promise<void>((r) => setTimeout(r, 60));

type Args = Record<string, unknown>;
const str = (a: Args, k: string) => String(a[k] ?? "");

export const api: Record<string, (a: Args) => unknown> = {
  async openVault(a) {
    await s().openVault({ id: str(a, "path"), name: str(a, "name"), path: str(a, "path") });
    return { name: s().vault?.name, path: s().vault?.path };
  },
  closeVault() {
    s().closeVault();
    useShown.setState({ mode: "blank", path: "" });
    return true;
  },
  async rescan() {
    if (s().vault) await s().rescan();
    return true;
  },

  // ------------------------------------------------------------ lists

  folder(a) {
    const folder = str(a, "path");
    const prefix = folder ? folder + "/" : "";
    const { files, notes, vault } = s();
    const children = (p: string) =>
      files.filter((f) => f.path.startsWith(p + "/") && !f.path.slice(p.length + 1).includes("/") && (f.kind === "folder" || VISIBLE.test(f.path))).length;
    const entries = files
      .filter((f) => f.path.startsWith(prefix) && !f.path.slice(prefix.length).includes("/"))
      .filter((f) => f.kind === "folder" || VISIBLE.test(f.path))
      .filter((f) => !isTemplatePath(f.path))
      .sort((x, y) => (x.kind === y.kind ? (x.kind === "folder" ? x.name.localeCompare(y.name) : y.mtime - x.mtime) : x.kind === "folder" ? -1 : 1))
      .map((f) => ({
        path: f.path,
        name: f.kind === "folder" ? f.name : nameOf(f.path),
        kind: f.kind === "folder" ? "folder" : /\.base$/i.test(f.path) ? "base" : "page",
        mtime: f.mtime,
        count: f.kind === "folder" ? children(f.path) : 0,
        excerpt: f.kind === "file" && notes[f.path] && !/\.base$/i.test(f.path) ? excerpt(notes[f.path].content, 110) : "",
        bookmarked: isBookmarked(f.path),
      }));
    return { title: folder ? folder.split("/").pop() : vault?.name ?? "", entries };
  },

  async today() {
    const { notes, files } = s();
    const dailyPath = await dailyNotePath();
    const daily = notes[dailyPath];
    const now = new Date();
    const due = vaultTasks(notes)
      .filter((t) => ["overdue", "today"].includes(bucketOf(t, now)))
      .slice(0, 6)
      .map(taskJson);
    const have = new Set(files.filter((f) => f.kind === "file").map((f) => f.path));
    const recent = useBookmarks.getState().recent.filter((p) => have.has(p) && VISIBLE.test(p) && !/\.base$/i.test(p) && !isTemplatePath(p));
    if (recent.length < 4)
      for (const f of [...files].filter((f) => f.kind === "file" && /\.md$/i.test(f.path)).sort((x, y) => y.mtime - x.mtime))
        if (!recent.includes(f.path) && !isTemplatePath(f.path)) recent.push(f.path);
    return {
      date: formatDate(now, "dddd D MMMM"),
      daily: { path: dailyPath, exists: !!daily, text: daily ? contentLines(daily.content) : "", hasTemplate: templatesNow().length > 0 },
      due,
      recent: recent.slice(0, 10).map((p) => ({ path: p, title: nameOf(p), excerpt: excerpt(notes[p]?.content ?? "", 100), mtime: notes[p]?.mtime ?? 0 })),
      bookmarks: bookmarkedPaths(useBookmarks.getState().items)
        .filter((p) => have.has(p) || files.some((f) => f.path === p))
        .map((p) => ({ path: p, title: nameOf(p), kind: files.find((f) => f.path === p)?.kind === "folder" ? "folder" : "page" })),
    };
  },

  tasks() {
    const now = new Date();
    const all = vaultTasks(s().notes);
    const order = ["overdue", "today", "week", "later", "none"] as const;
    const titles: Record<string, string> = { overdue: "Overdue", today: "Today", week: "Next 7 days", later: "Later", none: "No date" };
    const byDate = (x: Task, y: Task) =>
      (x.due ?? x.scheduled ?? "9999").localeCompare(y.due ?? y.scheduled ?? "9999") || y.priority - x.priority || x.path.localeCompare(y.path) || x.line - y.line;
    const groups = order
      .map((id) => ({ id, title: titles[id], tasks: all.filter((t) => bucketOf(t, now) === id).sort(byDate).map(taskJson) }))
      .filter((g) => g.tasks.length);
    const done = all
      .filter((t) => t.done)
      .sort((x, y) => (y.doneOn ?? "").localeCompare(x.doneOn ?? ""))
      .slice(0, 50)
      .map(taskJson);
    return { groups, done, open: all.filter((t) => !t.done).length };
  },

  dueCount() {
    const now = new Date();
    return vaultTasks(s().notes).filter((t) => ["overdue", "today"].includes(bucketOf(t, now))).length;
  },

  async toggleTask(a) {
    const path = str(a, "path");
    const content = s().notes[path]?.content;
    if (content === undefined) return false;
    const next = toggleTaskIn(content, { path, line: Number(a.line), raw: str(a, "raw"), done: !!a.done } as Task);
    if (next === null) return false;
    await s().saveNote(path, next);
    return true;
  },

  async jot(a) {
    const text = str(a, "text").trim();
    if (!text) return false;
    await appendToDaily(captureLines(text, !!a.task));
    return true;
  },

  search(a) {
    const q = str(a, "q");
    const hits = searchNotes(s().notes, q, 60).map((h) => ({ path: h.path, title: h.title, folder: h.folder, snippet: h.snippet ?? null, reason: h.reason ?? null }));
    const counts = new Map<string, number>();
    if (!q.trim()) for (const n of Object.values(s().notes)) for (const t of n.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    const tags = [...counts].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([tag, count]) => ({ tag, count }));
    return { hits, tags };
  },

  pageInfo(a) {
    const path = str(a, "path");
    const note = s().notes[path];
    const backlinks = (s().backlinks[path] ?? []).map((b) => ({ path: b, title: nameOf(b) }));
    const seen = new Set<string>();
    const links = (note?.links ?? [])
      .filter((l) => {
        const k = l.resolved ?? "?" + l.target;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .map((l) => ({ target: l.target, path: l.resolved ?? null, title: nameOf(l.resolved ?? l.target) }));
    return {
      title: nameOf(path),
      folder: parentOf(path),
      outline: note ? headingsOf(note.content) : [],
      backlinks,
      links,
      tags: note?.tags ?? [],
      bookmarked: isBookmarked(path),
      words: note ? countWords(note.content) : 0,
      mtime: note?.mtime ?? 0,
    };
  },

  folders() {
    return ["", ...s()
      .files.filter((f) => f.kind === "folder" && !f.path.split("/").some((p) => p.startsWith(".")))
      .map((f) => f.path)
      .sort((x, y) => x.localeCompare(y, undefined, { sensitivity: "base", numeric: true }))];
  },

  templates() {
    return templatesNow().map((t) => ({ path: t, name: templateName(t) }));
  },

  // ------------------------------------------------------------ templates

  /** Everything the Templates screen shows. */
  async templatesInfo() {
    const settings = await getTemplateSettings();
    const daily = settings.dailyTemplate.toLowerCase();
    return {
      templates: templateList().map((t) => ({
        ...t,
        isDaily: !!daily && t.path.replace(/\.md$/i, "").toLowerCase().endsWith(daily),
        symbol: STARTERS.find((x) => x.name.toLowerCase() === t.name.toLowerCase())?.symbol ?? null,
      })),
      starters: missingStarters().map(({ id, name, description, symbol }) => ({ id, name, description, symbol })),
      settings,
      placeholders: PLACEHOLDERS,
    };
  },
  async installStarter(a) {
    return installStarter(str(a, "id"));
  },
  async createTemplate(a) {
    return createTemplate(str(a, "name") || "New template");
  },
  async saveTemplateSettings(a) {
    return saveTemplateSettings((a.change ?? {}) as Partial<TemplateSettings>);
  },
  previewFormat(a) {
    return previewFormat(str(a, "format"));
  },

  // ------------------------------------------------------------ databases

  /** What a new database can be built from: folders, tags and properties in use. */
  databaseOptions() {
    const pages = Object.values(s().notes).filter((n) => /\.md$/i.test(n.path) && !isTemplatePath(n.path));
    const tags = new Map<string, number>();
    for (const n of pages) for (const t of n.tags) tags.set(t, (tags.get(t) ?? 0) + 1);
    return {
      folders: s()
        .files.filter((f) => f.kind === "folder" && !f.path.split("/").some((x) => x.startsWith(".")) && !isTemplatePath(f.path))
        .map((f) => f.path)
        .sort(),
      tags: [...tags].sort((a, b) => b[1] - a[1]).map(([tag, count]) => ({ tag, count })),
      properties: propertyIndex(pages)
        .filter((p) => !/^(tags|aliases|cssclasses|position)$/i.test(p.key))
        .map(({ key, count, values }) => ({ key, count, values })),
    };
  },
  /** How many pages a source picks up, a few of their names, and suggested columns. */
  databasePreview(a) {
    const source = a.source as Source;
    const pages = Object.values(s().notes).filter((n) => !isTemplatePath(n.path));
    const matched = pagesFor(source, pages);
    return {
      count: matched.length,
      names: matched.slice(0, 8).map((n) => nameOf(n.path)),
      description: describeSource(source),
      columns: columnsFor(matched).map(({ id, label, type, count }) => ({ id, label, type, count })),
    };
  },
  async createDatabase(a) {
    const source = a.source as Source;
    const saveIn = source.kind === "folder" ? source.folder.split("/").slice(0, -1).join("/") : "";
    return createDatabase({
      name: str(a, "name"),
      saveIn,
      source,
      columns: (a.columns as string[]) ?? [],
      layout: (str(a, "layout") || "table") as Layout,
    });
  },

  // ------------------------------------------------------------ actions

  async createNote(a) {
    return s().createNote(str(a, "folder"), str(a, "name") || "Untitled");
  },
  async openDaily() {
    return ensureDailyNote();
  },
  async newFromTemplate(a) {
    // The app pushes the new page itself.
    const name = str(a, "name") || `New ${templateName(str(a, "template")).toLowerCase()}`;
    const path = await newPageFromTemplate(str(a, "template"), str(a, "folder"), name, false);
    return path;
  },
  async createFolder(a) {
    return s().createFolder(str(a, "parent"), str(a, "name") || "New folder");
  },
  async rename(a) {
    const path = str(a, "path");
    const isFolder = s().files.some((f) => f.path === path && f.kind === "folder");
    const ext = isFolder ? "" : (path.match(/\.(md|base)$/i)?.[0] ?? "");
    const clean = str(a, "name").replace(/[\\/:*?"<>|#^[\]]/g, " ").trim();
    if (!clean) return path;
    const folder = parentOf(path);
    return (await s().move(path, (folder ? folder + "/" : "") + clean + ext)) ?? path;
  },
  async moveInto(a) {
    return (await s().moveInto(str(a, "path"), str(a, "folder"))) ?? str(a, "path");
  },
  async trash(a) {
    await s().trash(str(a, "path"));
    return true;
  },
  toggleBookmark(a) {
    toggleBookmark(str(a, "path"));
    return isBookmarked(str(a, "path"));
  },

  async history(a) {
    const versions = await listVersions(str(a, "path"));
    return versions.map((v) => ({ id: v.id ?? v.time, time: v.time, words: countWords(v.content), content: v.content }));
  },
  async restore(a) {
    const versions = await listVersions(str(a, "path"));
    const v = versions.find((x) => (x.id ?? x.time) === Number(a.id));
    if (!v) return false;
    await restoreVersion(str(a, "path"), v.content);
    return true;
  },

  async exportPage(a) {
    await exportNote(str(a, "path"), str(a, "format") as ExportFormat);
    return true;
  },
  async importFile(a) {
    const bytes = Uint8Array.from(atob(str(a, "base64")), (c) => c.charCodeAt(0));
    const [path] = await importFiles([new File([bytes], str(a, "name"))], str(a, "folder"));
    return path ?? null;
  },

  // ------------------------------------------------------------ the shown page

  showPage(a) {
    useShown.setState((x) => ({ mode: "page", path: str(a, "path"), seq: x.seq + 1 }));
    s().navigate({ kind: "note", path: str(a, "path") });
    return true;
  },
  showGraph() {
    useShown.setState((x) => ({ mode: "graph", path: "", seq: x.seq + 1 }));
    return true;
  },
  showBlank() {
    useShown.setState((x) => ({ mode: "blank", path: "", seq: x.seq + 1 }));
    return true;
  },
  find() {
    openFind();
    return true;
  },
  scrollToHeading(a) {
    scrollToHeading({ level: Number(a.level ?? 1), text: str(a, "text"), nth: Number(a.nth ?? 0) });
    return true;
  },
  blur() {
    (document.activeElement as HTMLElement | null)?.blur?.();
    return true;
  },

  // ------------------------------------------------------------ settings

  /** Pages, folders and last-opened time per vault (recorded when a vault opens). */
  vaultStats() {
    return vaultStats();
  },

  settings() {
    const sk = useSkin.getState();
    const skin = activeSkin();
    return {
      skin: skin.id,
      scheme: sk.scheme,
      effective: effectiveScheme(),
      forced: skin.colorScheme ?? null,
      accent: skin.swatch[2],
      // What the page behind the editor looks like right now, for the app's own surfaces.
      background: getComputedStyle(document.body).backgroundColor,
      text: getComputedStyle(document.body).color,
      theme: themeTokens(),
      skins: allSkins().map((x) => ({ id: x.id, name: x.name, description: x.description, swatch: x.swatch, colorScheme: x.colorScheme ?? null })),
      prefs: { ...prefs(), setPref: undefined },
    };
  },
  async setSkin(a) {
    useSkin.getState().setSkin(str(a, "id"));
    await painted();
    return api.settings(a);
  },
  async setScheme(a) {
    useSkin.getState().setScheme(str(a, "scheme") as "system" | "light" | "dark");
    await painted();
    return api.settings(a);
  },
  setPref(a) {
    const key = str(a, "key") as keyof Prefs;
    usePrefs.getState().setPref(key, a.value as never);
    return api.settings(a);
  },
};
