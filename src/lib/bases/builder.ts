// Friendly controls over Obsidian Bases. A database shows pages from one
// source (a folder, a tag or a property), narrowed by simple rules, sorted and
// with chosen columns. Everything maps to plain Bases expressions in the
// .base file, so Obsidian shows the same database; anything this editor
// doesn't understand is kept untouched.
import YAML from "yaml";
import type { PropertyValue } from "../markdown/note";
import { propertiesOf, propertyIndex, type PropType } from "../vault/query";
import type { Note } from "../vault/store";
import { matchFilter, parseBase, type FileRecord, type FilterNode } from "./base";

export type Source =
  | { kind: "folder"; folder: string; subfolders: boolean }
  | { kind: "tag"; tag: string }
  | { kind: "property"; key: string; value: string }
  | { kind: "all" };

export type Op = "is" | "is not" | "contains" | "does not contain" | "is empty" | "is not empty" | ">" | "<" | ">=" | "<=";
export type Rule = { property: string; op: Op; value: string } | { raw: string };

export const OPS: { op: Op; label: string; needsValue: boolean }[] = [
  { op: "is", label: "is", needsValue: true },
  { op: "is not", label: "is not", needsValue: true },
  { op: "contains", label: "contains", needsValue: true },
  { op: "does not contain", label: "doesn’t contain", needsValue: true },
  { op: "is empty", label: "is empty", needsValue: false },
  { op: "is not empty", label: "is not empty", needsValue: false },
  { op: ">", label: "is more than", needsValue: true },
  { op: "<", label: "is less than", needsValue: true },
  { op: ">=", label: "is at least", needsValue: true },
  { op: "<=", label: "is at most", needsValue: true },
];

const q = (s: string) => JSON.stringify(s);
/** A property reference that works for any name (note["My key"]). */
const ref = (key: string) => (/^[A-Za-z_][\w]*$/.test(key) ? key : `note[${q(key)}]`);
const lit = (v: string) => (v.trim() !== "" && !Number.isNaN(Number(v)) ? v.trim() : q(v));

// ------------------------------------------------------------------ sources

export function sourceExpression(s: Source): string | null {
  switch (s.kind) {
    case "folder":
      return s.subfolders || !s.folder ? `file.inFolder(${q(s.folder)})` : `file.folder == ${q(s.folder)}`;
    case "tag":
      return `file.hasTag(${q(s.tag.replace(/^#/, ""))})`;
    case "property":
      return s.value ? `${ref(s.key)} == ${lit(s.value)}` : `!${ref(s.key)}.isEmpty()`;
    case "all":
      return null;
  }
}

/** Reads the source back from a base's top-level filters (the first recognised term). */
export function sourceOf(filters: FilterNode | undefined): Source {
  const terms = typeof filters === "string" ? [filters] : filters && "and" in filters ? (filters.and ?? []) : [];
  for (const t of terms) {
    if (typeof t !== "string") continue;
    let m = t.match(/^file\.inFolder\(\s*["']([^"']*)["']\s*\)$/);
    if (m) return { kind: "folder", folder: m[1], subfolders: true };
    m = t.match(/^file\.folder\s*==\s*["']([^"']*)["']$/);
    if (m) return { kind: "folder", folder: m[1], subfolders: false };
    m = t.match(/^file\.hasTag\(\s*["']([^"']*)["']\s*\)$/);
    if (m) return { kind: "tag", tag: m[1] };
    m = t.match(/^!(?:note\[\s*"([^"]+)"\s*\]|([A-Za-z_]\w*))\.isEmpty\(\)$/);
    if (m) return { kind: "property", key: m[1] ?? m[2], value: "" };
    m = t.match(/^(?:note\[\s*"([^"]+)"\s*\]|([A-Za-z_]\w*))\s*==\s*(?:"([^"]*)"|([\d.]+))$/);
    if (m && m[2] !== "file") return { kind: "property", key: m[1] ?? m[2], value: m[3] ?? m[4] };
  }
  return { kind: "all" };
}

export function describeSource(s: Source): string {
  switch (s.kind) {
    case "folder":
      return s.folder ? `Pages in ${s.folder}${s.subfolders ? "" : " (not subfolders)"}` : "All pages";
    case "tag":
      return `Pages tagged #${s.tag}`;
    case "property":
      return s.value ? `Pages where ${s.key} is ${s.value}` : `Pages with ${s.key}`;
    case "all":
      return "All pages";
  }
}

// ------------------------------------------------------------------ rules

export function ruleExpression(r: Rule): string {
  if ("raw" in r) return r.raw;
  const p = ref(r.property);
  switch (r.op) {
    case "is":
      return `${p} == ${lit(r.value)}`;
    case "is not":
      return `${p} != ${lit(r.value)}`;
    case "contains":
      return `${p}.contains(${q(r.value)})`;
    case "does not contain":
      return `!${p}.contains(${q(r.value)})`;
    case "is empty":
      return `${p}.isEmpty()`;
    case "is not empty":
      return `!${p}.isEmpty()`;
    default:
      return `${p} ${r.op} ${lit(r.value)}`;
  }
}

const PROP = String.raw`(?:note\[\s*"([^"]+)"\s*\]|([A-Za-z_]\w*))`;
const VAL = String.raw`(?:"((?:[^"\\]|\\.)*)"|(-?[\d.]+))`;

export function parseRule(expr: string): Rule {
  const e = expr.trim();
  const key = (m: RegExpMatchArray) => m[1] ?? m[2];
  const val = (m: RegExpMatchArray, i: number) => (m[i] !== undefined ? JSON.parse(`"${m[i]}"`) : m[i + 1]) as string;
  let m = e.match(new RegExp(`^${PROP}\\s*(==|!=|>=|<=|>|<)\\s*${VAL}$`));
  if (m && key(m) !== "file") {
    const op = { "==": "is", "!=": "is not" }[m[3]] ?? m[3];
    return { property: key(m), op: op as Op, value: val(m, 4) };
  }
  m = e.match(new RegExp(`^(!?)${PROP}\\.contains\\(\\s*${VAL}\\s*\\)$`));
  if (m) return { property: m[2] ?? m[3], op: m[1] ? "does not contain" : "contains", value: val(m, 4) };
  m = e.match(new RegExp(`^(!?)${PROP}\\.isEmpty\\(\\)$`));
  if (m) return { property: m[2] ?? m[3], op: m[1] ? "is not empty" : "is empty", value: "" };
  return { raw: e };
}

export function describeRule(r: Rule): string {
  if ("raw" in r) return r.raw;
  const op = OPS.find((o) => o.op === r.op)!;
  return op.needsValue ? `${r.property} ${op.label} ${r.value}` : `${r.property} ${op.label}`;
}

/** A view's filters as rules (top-level "and" only; anything else stays as raw). */
export function rulesOf(filters: FilterNode | undefined): Rule[] {
  if (!filters) return [];
  if (typeof filters === "string") return [parseRule(filters)];
  if (filters.and) return filters.and.map((f) => (typeof f === "string" ? parseRule(f) : { raw: YAML.stringify(f).trim() }));
  return [{ raw: YAML.stringify(filters).trim() }];
}

// ------------------------------------------------------------------ pages and columns

export function recordOf(n: Note, size = n.content.length): FileRecord {
  return { path: n.path, mtime: n.mtime, size, properties: propertiesOf(n), tags: n.tags, links: n.links.map((l) => l.resolved ?? l.target) };
}

/** Pages a source picks out (before rules), for previews. */
export function pagesFor(source: Source, notes: Note[]): Note[] {
  const expr = sourceExpression(source);
  return notes.filter((n) => /\.md$/i.test(n.path) && (!expr || matchFilter(expr, recordOf(n)).pass));
}

export type ColumnInfo = { id: string; label: string; type: PropType | "file"; count: number; values: { value: string; count: number }[] };

/** Columns worth offering for these pages: their properties (most used first), then file facts. */
export function columnsFor(pages: Note[]): ColumnInfo[] {
  const props = propertyIndex(pages)
    // Tags come from the file (file.tags covers frontmatter and inline tags).
    .filter((p) => !/^(position|cssclasses?|tags)$/i.test(p.key))
    .map((p) => ({ id: p.key, label: p.key.charAt(0).toUpperCase() + p.key.slice(1), type: p.type, count: p.count, values: p.values }));
  const file: ColumnInfo[] = [
    { id: "file.mtime", label: "Modified", type: "file", count: pages.length, values: [] },
    { id: "file.ctime", label: "Created", type: "file", count: pages.length, values: [] },
    { id: "file.folder", label: "Folder", type: "file", count: pages.length, values: [] },
    { id: "file.tags", label: "Tags", type: "file", count: pages.length, values: [] },
  ];
  return [...props, ...file];
}

// ------------------------------------------------------------------ files

export type Layout = "table" | "cards" | "list";

export function newBase(opts: { source: Source; columns: string[]; layout: Layout }): string {
  const expr = sourceExpression(opts.source);
  const order = ["file.name", ...opts.columns];
  const layouts: Layout[] = [opts.layout, ...(["table", "cards", "list"] as Layout[]).filter((l) => l !== opts.layout)].slice(0, 2);
  const names: Record<Layout, string> = { table: "Table", cards: "Cards", list: "List" };
  return YAML.stringify({
    ...(expr ? { filters: { and: [expr] } } : {}),
    views: layouts.map((type) => ({ type, name: names[type], order })),
  });
}

type Doc = ReturnType<typeof YAML.parseDocument>;

/** Edits a .base file through its YAML document, keeping comments and unknown keys. */
export function editBase(text: string, edit: (doc: Doc) => void): string {
  const doc = YAML.parseDocument(text || "{}");
  edit(doc);
  return String(doc);
}

export function setSource(text: string, source: Source): string {
  return editBase(text, (doc) => {
    const base = parseBase(text);
    const terms = base.filters && typeof base.filters === "object" && "and" in base.filters ? [...(base.filters.and ?? [])] : base.filters ? [base.filters] : [];
    const isSource = (t: FilterNode) => typeof t === "string" && sourceOf(t).kind !== "all";
    const rest = terms.filter((t) => !isSource(t));
    const expr = sourceExpression(source);
    const next = expr ? [expr, ...rest] : rest;
    if (next.length) doc.setIn(["filters"], doc.createNode({ and: next }));
    else doc.deleteIn(["filters"]);
  });
}

export function setViewRules(text: string, view: number, rules: Rule[]): string {
  return editBase(text, (doc) => {
    ensureViews(doc, text);
    const exprs = rules.map(ruleExpression).filter(Boolean);
    if (exprs.length) doc.setIn(["views", view, "filters"], doc.createNode({ and: exprs }));
    else doc.deleteIn(["views", view, "filters"]);
  });
}

export function setViewSort(text: string, view: number, sort: { property: string; direction: "ASC" | "DESC" }[]): string {
  return editBase(text, (doc) => {
    ensureViews(doc, text);
    if (sort.length) doc.setIn(["views", view, "sort"], doc.createNode(sort));
    else doc.deleteIn(["views", view, "sort"]);
  });
}

export function setViewOrder(text: string, view: number, order: string[]): string {
  return editBase(text, (doc) => {
    ensureViews(doc, text);
    doc.setIn(["views", view, "order"], doc.createNode(order));
  });
}

export function setColumnName(text: string, column: string, name: string): string {
  return editBase(text, (doc) => {
    if (name.trim()) doc.setIn(["properties", column, "displayName"], name.trim());
    else doc.deleteIn(["properties", column, "displayName"]);
  });
}

export function addView(text: string, type: Layout, name: string, order: string[]): string {
  return editBase(text, (doc) => {
    ensureViews(doc, text);
    const views = doc.getIn(["views"]) as YAML.YAMLSeq;
    views.add(doc.createNode({ type, name, order }));
  });
}

export function renameView(text: string, view: number, name: string): string {
  return editBase(text, (doc) => {
    ensureViews(doc, text);
    doc.setIn(["views", view, "name"], name);
  });
}

export function removeView(text: string, view: number): string {
  return editBase(text, (doc) => {
    ensureViews(doc, text);
    doc.deleteIn(["views", view]);
  });
}

/** A base with no views shows a default table; make it real before editing it. */
function ensureViews(doc: Doc, text: string) {
  if (doc.getIn(["views"])) return;
  const v = parseBase(text).views[0];
  doc.setIn(["views"], doc.createNode([{ type: v.type, name: v.name, order: v.order }]));
}

/** Properties a new page should start with so it lands in this database. */
export function seedFor(source: Source): Record<string, PropertyValue> {
  if (source.kind === "tag") return { tags: [source.tag] };
  if (source.kind === "property") return { [source.key]: source.value ? (Number.isNaN(Number(source.value)) ? source.value : Number(source.value)) : "" };
  return {};
}
