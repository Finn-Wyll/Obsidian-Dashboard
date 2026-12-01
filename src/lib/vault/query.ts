// Search queries with properties. Plain words match a page's name, text and
// property values; structured terms narrow by property, tag or folder:
//
//   status:active        a property containing "active"
//   status:"in progress" a phrase
//   rating>3  due<2026-12-31   numbers and dates compare
//   [author]  author:    pages that have the property at all
//   [status:done]        Obsidian's own syntax works too
//   tag:book  path:Projects  file:meeting
//   -status:done         any term can be negated with a leading minus
import { parseNote, type Properties, type PropertyValue } from "../markdown/note";
import type { Note } from "./store";

export type Term =
  | { kind: "text"; text: string; not: boolean }
  | { kind: "has"; key: string; not: boolean }
  | { kind: "prop"; key: string; value: string; not: boolean }
  | { kind: "cmp"; key: string; op: ">" | "<" | ">=" | "<="; value: string; not: boolean }
  | { kind: "tag"; value: string; not: boolean }
  | { kind: "path"; value: string; not: boolean }
  | { kind: "file"; value: string; not: boolean };

/** Splits a query into terms, keeping quoted phrases together. */
export function parseQuery(query: string): Term[] {
  const parts = query.match(/-?\[[^\]]*\]|-?[^\s"]+:"[^"]*"|-?"[^"]*"|\S+/g) ?? [];
  const out: Term[] = [];
  for (let raw of parts) {
    let not = false;
    if (raw.startsWith("-") && raw.length > 1) {
      not = true;
      raw = raw.slice(1);
    }
    const unq = (s: string) => s.replace(/^"|"$/g, "").trim();
    const bracket = raw.match(/^\[([^\]:]+)(?::([^\]]*))?\]$/);
    if (bracket) {
      const key = bracket[1].trim();
      out.push(bracket[2] === undefined || !bracket[2].trim() ? { kind: "has", key, not } : { kind: "prop", key, value: unq(bracket[2]), not });
      continue;
    }
    if (raw.startsWith("#") && raw.length > 1) {
      out.push({ kind: "tag", value: raw.slice(1), not });
      continue;
    }
    const cmp = raw.match(/^([\p{L}\w.-]+)(>=|<=|>|<)(.+)$/u);
    if (cmp) {
      out.push({ kind: "cmp", key: cmp[1], op: cmp[2] as ">", value: unq(cmp[3]), not });
      continue;
    }
    const kv = raw.match(/^([\p{L}\w.-]+):(.*)$/u);
    if (kv && !/^https?$/i.test(kv[1])) {
      const key = kv[1].toLowerCase();
      const value = unq(kv[2]);
      if (key === "tag") out.push({ kind: "tag", value: value.replace(/^#/, ""), not });
      else if (key === "path" || key === "folder") out.push({ kind: "path", value, not });
      else if (key === "file" || key === "title" || key === "name") out.push({ kind: "file", value, not });
      else if (!value) out.push({ kind: "has", key: kv[1], not });
      else out.push({ kind: "prop", key: kv[1], value, not });
      continue;
    }
    const text = unq(raw);
    if (text) out.push({ kind: "text", text, not });
  }
  return out;
}

/** True when the query uses any property, tag or folder term. */
export const isStructured = (terms: Term[]) => terms.some((t) => t.kind !== "text");

// Parsed properties, cached per note text (search runs on every keystroke).
const cache = new Map<string, { content: string; props: Properties }>();
export function propertiesOf(note: { path: string; content: string }): Properties {
  const hit = cache.get(note.path);
  if (hit && hit.content === note.content) return hit.props;
  const props = /^---\r?\n/.test(note.content) ? parseNote(note.content).properties : {};
  cache.set(note.path, { content: note.content, props });
  return props;
}

const lower = (v: PropertyValue): string[] =>
  v === null || v === undefined ? [] : Array.isArray(v) ? v.map((x) => String(x).toLowerCase()) : [String(v).toLowerCase()];

/** Finds a property by name, ignoring case. */
function prop(props: Properties, key: string): { key: string; value: PropertyValue } | null {
  if (key in props) return { key, value: props[key] };
  const k = Object.keys(props).find((x) => x.toLowerCase() === key.toLowerCase());
  return k ? { key: k, value: props[k] } : null;
}

function compare(a: PropertyValue, op: string, b: string): boolean {
  const x = Array.isArray(a) ? a[0] : a;
  if (x === null || x === undefined || x === "") return false;
  const n1 = Number(x);
  const n2 = Number(b);
  const both = !Number.isNaN(n1) && !Number.isNaN(n2) && String(x).trim() !== "";
  const l = both ? n1 : String(x).toLowerCase();
  const r = both ? n2 : b.toLowerCase();
  return op === ">" ? l > r : op === "<" ? l < r : op === ">=" ? l >= r : l <= r;
}

export type Match = {
  /** Why it matched, for the result line: "status: active". */
  reason?: string;
  /** A plain word was found in the page's name. */
  inTitle: boolean;
};

/** Does a page satisfy every term? Returns how, or null. */
export function matchNote(note: Note, terms: Term[], body: () => string): Match | null {
  const props = propertiesOf(note);
  const title = note.path.split("/").pop()!.replace(/\.(md|base)$/i, "").toLowerCase();
  let reason: string | undefined;
  let inTitle = false;
  for (const t of terms) {
    let ok = false;
    switch (t.kind) {
      case "text": {
        const q = t.text.toLowerCase();
        if (title.includes(q)) {
          ok = true;
          inTitle = true;
        } else {
          const pv = Object.entries(props).find(([, v]) => lower(v).some((x) => x.includes(q)));
          if (pv) {
            ok = true;
            reason ??= `${pv[0]}: ${Array.isArray(pv[1]) ? pv[1].join(", ") : pv[1]}`;
          } else ok = body().toLowerCase().includes(q);
        }
        break;
      }
      case "has":
        ok = (() => {
          const p = prop(props, t.key);
          return !!p && lower(p.value).some((x) => x !== "");
        })();
        if (ok && !t.not) reason ??= `has ${t.key}`;
        break;
      case "prop": {
        const p = prop(props, t.key);
        ok = !!p && lower(p.value).some((x) => x.includes(t.value.toLowerCase()));
        if (ok && p && !t.not) reason ??= `${p.key}: ${Array.isArray(p.value) ? p.value.join(", ") : p.value}`;
        break;
      }
      case "cmp": {
        const p = prop(props, t.key);
        ok = !!p && compare(p.value, t.op, t.value);
        if (ok && p && !t.not) reason ??= `${p.key}: ${p.value}`;
        break;
      }
      case "tag": {
        const want = t.value.toLowerCase();
        ok = note.tags.some((x) => x.toLowerCase() === want || x.toLowerCase().startsWith(want + "/"));
        break;
      }
      case "path":
        ok = note.path.toLowerCase().includes(t.value.toLowerCase());
        break;
      case "file":
        ok = title.includes(t.value.toLowerCase());
        break;
    }
    if (ok === t.not) return null;
  }
  return { reason, inTitle };
}

/** Every property used in the vault, with how many pages use it and its common values. */
export function propertyIndex(notes: Note[]) {
  const keys = new Map<string, { count: number; values: Map<string, number>; types: Set<string> }>();
  for (const n of notes) {
    for (const [k, v] of Object.entries(propertiesOf(n))) {
      const e = keys.get(k) ?? { count: 0, values: new Map(), types: new Set() };
      e.count++;
      e.types.add(Array.isArray(v) ? "list" : v === null ? "empty" : typeof v);
      for (const x of Array.isArray(v) ? v : [v]) {
        if (x === null || x === undefined || x === "") continue;
        const s = String(x);
        if (s.length <= 60) e.values.set(s, (e.values.get(s) ?? 0) + 1);
      }
      keys.set(k, e);
    }
  }
  return [...keys.entries()]
    .map(([key, e]) => ({
      key,
      count: e.count,
      type: guessType(key, e.types, [...e.values.keys()]),
      values: [...e.values.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([value, count]) => ({ value, count })),
    }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

export type PropType = "text" | "number" | "checkbox" | "date" | "list" | "link";

/** What kind of values a property holds, for picking the right editor. */
export function guessType(key: string, types: Set<string>, samples: string[]): PropType {
  if (types.has("boolean")) return "checkbox";
  if (types.has("list") || /^(tags|aliases|cssclasses)$/i.test(key)) return "list";
  if (types.has("number")) return "number";
  if (samples.length && samples.every((s) => /^\d{4}-\d{2}-\d{2}/.test(s))) return "date";
  if (samples.length && samples.every((s) => /^\[\[.*\]\]$/.test(s))) return "link";
  return "text";
}
