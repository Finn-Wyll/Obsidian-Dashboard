// Daily notes and templates, configured the way Obsidian's core plugins are
// (.obsidian/daily-notes.json and .obsidian/templates.json), so both apps put
// today's note in the same place and fill templates the same way.

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** ISO week number (Moment's W / WW). */
function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - yearStart.getTime()) / 864e5 + 1) / 7);
}

/** The subset of Moment.js formatting that Obsidian users put in note names and templates. */
export function formatDate(d: Date, format: string): string {
  const tokens: Record<string, () => string> = {
    YYYY: () => String(d.getFullYear()),
    YY: () => pad(d.getFullYear() % 100),
    MMMM: () => MONTHS[d.getMonth()],
    MMM: () => MONTHS[d.getMonth()].slice(0, 3),
    MM: () => pad(d.getMonth() + 1),
    M: () => String(d.getMonth() + 1),
    Do: () => ordinal(d.getDate()),
    DD: () => pad(d.getDate()),
    D: () => String(d.getDate()),
    dddd: () => DAYS[d.getDay()],
    ddd: () => DAYS[d.getDay()].slice(0, 3),
    dd: () => DAYS[d.getDay()].slice(0, 2),
    WW: () => pad(isoWeek(d)),
    W: () => String(isoWeek(d)),
    HH: () => pad(d.getHours()),
    H: () => String(d.getHours()),
    hh: () => pad(d.getHours() % 12 || 12),
    h: () => String(d.getHours() % 12 || 12),
    mm: () => pad(d.getMinutes()),
    m: () => String(d.getMinutes()),
    ss: () => pad(d.getSeconds()),
    A: () => (d.getHours() < 12 ? "AM" : "PM"),
    a: () => (d.getHours() < 12 ? "am" : "pm"),
  };
  // Longest tokens first; [text] is literal, as in Moment.
  const re = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|Do|DD|D|dddd|ddd|dd|WW|W|HH|H|hh|h|mm|m|ss|A|a/g;
  return format.replace(re, (m, literal?: string) => (literal !== undefined ? literal : tokens[m]()));
}

export type DailyConfig = { folder: string; format: string; template: string };
export type TemplatesConfig = { folder: string; dateFormat: string; timeFormat: string };

const clean = (p: unknown) => (typeof p === "string" ? p.trim().replace(/^\/+|\/+$/g, "") : "");

export function dailyConfig(json: string | null): DailyConfig {
  let c: Record<string, unknown> = {};
  try {
    c = JSON.parse(json ?? "{}");
  } catch {
    /* defaults */
  }
  return {
    folder: clean(c.folder),
    format: (typeof c.format === "string" && c.format.trim()) || "YYYY-MM-DD",
    template: clean(c.template).replace(/\.md$/i, ""),
  };
}

export function templatesConfig(json: string | null): TemplatesConfig {
  let c: Record<string, unknown> = {};
  try {
    c = JSON.parse(json ?? "{}");
  } catch {
    /* defaults */
  }
  return {
    folder: clean(c.folder) || "Templates",
    dateFormat: (typeof c.dateFormat === "string" && c.dateFormat.trim()) || "YYYY-MM-DD",
    timeFormat: (typeof c.timeFormat === "string" && c.timeFormat.trim()) || "HH:mm",
  };
}

/** Vault path of the daily note for `date`. The format may contain folders, like Obsidian allows. */
export function dailyPath(cfg: DailyConfig, date: Date): string {
  return [cfg.folder, formatDate(date, cfg.format)].filter(Boolean).join("/") + ".md";
}

/** Fill {{title}}, {{date}}, {{time}}, {{date:FORMAT}} and {{time:FORMAT}}, as Obsidian's Templates plugin does. */
export function renderTemplate(text: string, title: string, cfg: TemplatesConfig, now = new Date()): string {
  return text.replace(/\{\{\s*(title|date|time)\s*(?::([^}]*))?\}\}/gi, (_, key: string, fmt?: string) => {
    const k = key.toLowerCase();
    if (k === "title") return title;
    return formatDate(now, fmt?.trim() || (k === "date" ? cfg.dateFormat : cfg.timeFormat));
  });
}
