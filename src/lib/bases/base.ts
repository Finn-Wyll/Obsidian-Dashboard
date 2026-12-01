// A subset of Obsidian Bases: enough to show and edit the common table and
// card views. Unsupported expressions never hide notes; they are reported.
import YAML from "yaml";
import type { Properties, PropertyValue } from "../markdown/note";

export type FilterNode = string | { and?: FilterNode[]; or?: FilterNode[]; not?: FilterNode[] };

export type BaseView = {
  type: "table" | "cards" | "list" | string;
  name: string;
  order: string[];
  filters?: FilterNode;
  sort?: { property: string; direction: "ASC" | "DESC" }[];
  limit?: number;
};

export type BaseFile = {
  filters?: FilterNode;
  views: BaseView[];
  properties: Record<string, { displayName?: string }>;
  raw: Record<string, unknown>;
};

export function parseBase(text: string): BaseFile {
  let raw: Record<string, unknown> = {};
  try {
    raw = (YAML.parse(text) as Record<string, unknown>) ?? {};
  } catch {
    raw = {};
  }
  const views = Array.isArray(raw.views) ? (raw.views as Record<string, unknown>[]) : [];
  return {
    filters: raw.filters as FilterNode | undefined,
    properties: (raw.properties as BaseFile["properties"]) ?? {},
    raw,
    views: (views.length ? views : [{ type: "table", name: "Table" }]).map((v, i) => ({
      type: String(v.type ?? "table"),
      name: String(v.name ?? `View ${i + 1}`),
      order: Array.isArray(v.order) ? v.order.map(String) : ["file.name"],
      filters: v.filters as FilterNode | undefined,
      sort: Array.isArray(v.sort) ? (v.sort as BaseView["sort"]) : undefined,
      limit: typeof v.limit === "number" ? v.limit : undefined,
    })),
  };
}

export type FileRecord = {
  path: string;
  mtime: number;
  size: number;
  properties: Properties;
  tags: string[];
  links: string[];
};

// ---------------------------------------------------------------------------
// Expression language (subset)

type Tok = { t: "num" | "str" | "id" | "op" | "punc"; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      let s = "";
      while (j < src.length && src[j] !== c) {
        if (src[j] === "\\") j++;
        s += src[j++];
      }
      out.push({ t: "str", v: s });
      i = j + 1;
    } else if (/[0-9]/.test(c)) {
      const m = src.slice(i).match(/^\d+(\.\d+)?/)!;
      out.push({ t: "num", v: m[0] });
      i += m[0].length;
    } else if (/[A-Za-z_]/.test(c)) {
      const m = src.slice(i).match(/^[A-Za-z_][\w]*/)!;
      out.push({ t: "id", v: m[0] });
      i += m[0].length;
    } else {
      const two = src.slice(i, i + 2);
      if (["==", "!=", ">=", "<=", "&&", "||"].includes(two)) {
        out.push({ t: "op", v: two });
        i += 2;
      } else if ("<>!+-*/%".includes(c)) {
        out.push({ t: "op", v: c });
        i++;
      } else if ("().,[]".includes(c)) {
        out.push({ t: "punc", v: c });
        i++;
      } else throw new Error(`Unexpected “${c}”`);
    }
  }
  return out;
}

type Value = PropertyValue | number | Date | Value[] | { __file: FileRecord } | undefined;

class Unsupported extends Error {}

function evaluate(src: string, rec: FileRecord, now: Date): Value {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const eat = (v?: string) => {
    const t = toks[p++];
    if (!t || (v && t.v !== v)) throw new Error(`Expected ${v}`);
    return t;
  };

  const fileObj = { __file: rec };

  function member(obj: Value, name: string, args: Value[] | null): Value {
    if (obj && typeof obj === "object" && "__file" in obj) {
      const f = obj.__file;
      const nameNoExt = f.path.split("/").pop()!;
      const basename = nameNoExt.replace(/\.[^.]+$/, "");
      const folder = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
      switch (name) {
        case "name":
          return nameNoExt;
        case "basename":
          return basename;
        case "path":
          return f.path;
        case "folder":
          return folder;
        case "ext":
          return nameNoExt.includes(".") ? nameNoExt.split(".").pop()! : "";
        case "mtime":
        case "ctime":
          return new Date(f.mtime);
        case "size":
          return f.size;
        case "tags":
          return f.tags;
        case "links":
          return f.links;
        case "inFolder": {
          const want = String(args?.[0] ?? "").replace(/^\/|\/$/g, "");
          return want === "" || folder === want || folder.startsWith(want + "/");
        }
        case "hasTag":
          return (args ?? []).some((t) => {
            const want = String(t).replace(/^#/, "").toLowerCase();
            return f.tags.some((x) => x === want || x.startsWith(want + "/"));
          });
        case "hasLink":
          return (args ?? []).some((t) => f.links.some((l) => l.toLowerCase().includes(String(t).toLowerCase())));
        case "hasProperty":
          return String(args?.[0]) in f.properties;
      }
      throw new Unsupported(`file.${name}`);
    }
    if (typeof obj === "string") {
      const a = String(args?.[0] ?? "");
      switch (name) {
        case "contains":
          return obj.toLowerCase().includes(a.toLowerCase());
        case "startsWith":
          return obj.startsWith(a);
        case "endsWith":
          return obj.endsWith(a);
        case "lower":
          return obj.toLowerCase();
        case "upper":
          return obj.toUpperCase();
        case "length":
          return obj.length;
        case "isEmpty":
          return obj.length === 0;
      }
    }
    if (Array.isArray(obj)) {
      switch (name) {
        case "contains":
          return obj.some((x) => String(x).toLowerCase() === String(args?.[0] ?? "").toLowerCase());
        case "length":
          return obj.length;
        case "isEmpty":
          return obj.length === 0;
      }
    }
    if (obj === undefined || obj === null) {
      if (name === "isEmpty") return true;
      return undefined;
    }
    throw new Unsupported(`.${name}`);
  }

  function primary(): Value {
    const t = eat();
    if (t.t === "num") return Number(t.v);
    if (t.t === "str") return t.v;
    if (t.v === "(") {
      const v = or();
      eat(")");
      return v;
    }
    if (t.v === "[") {
      const items: Value[] = [];
      while (peek() && peek().v !== "]") {
        items.push(or());
        if (peek()?.v === ",") eat(",");
      }
      eat("]");
      return items;
    }
    if (t.t === "id") {
      if (t.v === "true") return true;
      if (t.v === "false") return false;
      if (t.v === "null") return null;
      if (t.v === "file") return fileObj;
      if (t.v === "note") return { __note: true } as unknown as Value;
      if (peek()?.v === "(") {
        const args = callArgs();
        if (t.v === "today" || t.v === "now") return now;
        if (t.v === "date") return new Date(String(args[0]));
        throw new Unsupported(`${t.v}()`);
      }
      return prop(t.v);
    }
    throw new Error(`Unexpected ${t.v}`);
  }

  function prop(name: string): Value {
    const v = rec.properties[name];
    return v ?? undefined;
  }

  function callArgs(): Value[] {
    eat("(");
    const args: Value[] = [];
    while (peek() && peek().v !== ")") {
      args.push(or());
      if (peek()?.v === ",") eat(",");
    }
    eat(")");
    return args;
  }

  function postfix(): Value {
    let v = primary();
    while (peek()?.v === "." || peek()?.v === "[") {
      if (peek()?.v === "[") {
        // note["Property with spaces"] or list[0]
        eat("[");
        const key = or();
        eat("]");
        if (v && typeof v === "object" && "__note" in (v as object)) v = prop(String(key));
        else if (Array.isArray(v)) v = v[Number(key)];
        else throw new Unsupported("[ ]");
        continue;
      }
      eat(".");
      const name = eat().v;
      if (v && typeof v === "object" && "__note" in (v as object)) {
        v = prop(name);
        continue;
      }
      const args = peek()?.v === "(" ? callArgs() : null;
      v = member(v, name, args);
    }
    return v;
  }

  function unary(): Value {
    if (peek()?.v === "!") {
      eat("!");
      return !truthy(unary());
    }
    if (peek()?.v === "-") {
      eat("-");
      return -Number(unary());
    }
    return postfix();
  }

  function cmp(): Value {
    const left = unary();
    const op = peek();
    if (op && ["==", "!=", ">", "<", ">=", "<="].includes(op.v)) {
      eat();
      return compare(left, op.v, unary());
    }
    return left;
  }

  function and(): Value {
    let v = cmp();
    while (peek()?.v === "&&") {
      eat();
      const r = cmp();
      v = truthy(v) && truthy(r);
    }
    return v;
  }

  function or(): Value {
    let v = and();
    while (peek()?.v === "||") {
      eat();
      const r = and();
      v = truthy(v) || truthy(r);
    }
    return v;
  }

  const result = or();
  if (p < toks.length) throw new Error("Unexpected input");
  return result;
}

function truthy(v: Value): boolean {
  if (Array.isArray(v)) return v.length > 0;
  return Boolean(v);
}

function scalar(v: Value): string | number | boolean | null {
  if (v instanceof Date) return v.getTime();
  if (Array.isArray(v)) return v.join(", ");
  if (v === undefined) return null;
  if (typeof v === "object" && v !== null) return null;
  return v as string | number | boolean | null;
}

function compare(a: Value, op: string, b: Value): boolean {
  let x = scalar(a);
  let y = scalar(b);
  if (typeof x === "string" && typeof y === "number" && !Number.isNaN(Number(x))) x = Number(x);
  if (typeof y === "string" && typeof x === "number" && !Number.isNaN(Number(y))) y = Number(y);
  if (typeof x === "string" && typeof y === "string") {
    x = x.toLowerCase();
    y = y.toLowerCase();
  }
  switch (op) {
    case "==":
      return x === y;
    case "!=":
      return x !== y;
    case ">":
      return x !== null && y !== null && x > y;
    case "<":
      return x !== null && y !== null && x < y;
    case ">=":
      return x !== null && y !== null && x >= y;
    case "<=":
      return x !== null && y !== null && x <= y;
  }
  return false;
}

export type FilterResult = { pass: boolean; unsupported: string[] };

export function matchFilter(node: FilterNode | undefined, rec: FileRecord, now = new Date()): FilterResult {
  const unsupported: string[] = [];
  const run = (n: FilterNode | undefined): boolean => {
    if (n === undefined || n === null) return true;
    if (typeof n === "string") {
      try {
        return truthy(evaluate(n, rec, now));
      } catch (e) {
        unsupported.push(e instanceof Unsupported ? e.message : n);
        return true;
      }
    }
    if (n.and) return n.and.every(run);
    if (n.or) return n.or.length === 0 || n.or.some(run);
    if (n.not) return !n.not.some(run);
    return true;
  };
  return { pass: run(node), unsupported };
}

/** Value for a column id such as "file.name", "note.status" or "status". */
export function columnValue(column: string, rec: FileRecord): Value {
  if (column.startsWith("formula.")) return undefined;
  try {
    return evaluate(column.replace(/^note\./, "note."), rec, new Date());
  } catch {
    return undefined;
  }
}

export function columnLabel(column: string, base: BaseFile): string {
  const custom = base.properties[column]?.displayName ?? base.properties[column.replace(/^note\./, "")]?.displayName;
  if (custom) return custom;
  const map: Record<string, string> = {
    "file.name": "Name",
    "file.basename": "Name",
    "file.mtime": "Modified",
    "file.ctime": "Created",
    "file.folder": "Folder",
    "file.tags": "Tags",
    "file.size": "Size",
    "file.path": "Path",
  };
  if (map[column]) return map[column];
  const name = column.replace(/^(note|file)\./, "");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Property key a column edits, or null for computed columns. */
export function editableKey(column: string): string | null {
  if (column.startsWith("file.") || column.startsWith("formula.")) return null;
  return column.replace(/^note\./, "");
}

export function runView(base: BaseFile, view: BaseView, records: FileRecord[]) {
  const unsupported = new Set<string>();
  let rows = records.filter((r) => {
    if (!/\.md$/i.test(r.path)) return false;
    const a = matchFilter(base.filters, r);
    const b = matchFilter(view.filters, r);
    a.unsupported.forEach((u) => unsupported.add(u));
    b.unsupported.forEach((u) => unsupported.add(u));
    return a.pass && b.pass;
  });
  for (const s of [...(view.sort ?? [])].reverse()) {
    const dir = String(s.direction).toUpperCase() === "DESC" ? -1 : 1;
    rows = [...rows].sort((x, y) => {
      const a = scalar(columnValue(s.property, x));
      const b = scalar(columnValue(s.property, y));
      if (a === b) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      return (a > b ? 1 : -1) * dir;
    });
  }
  if (!view.sort?.length) rows.sort((a, b) => a.path.localeCompare(b.path));
  if (view.limit) rows = rows.slice(0, view.limit);
  return { rows, unsupported: [...unsupported] };
}

/** The folder new rows should be created in, from a file.inFolder() filter. */
export function targetFolder(base: BaseFile): string {
  const find = (n: FilterNode | undefined): string | null => {
    if (!n) return null;
    if (typeof n === "string") return n.match(/file\.inFolder\(\s*["']([^"']*)["']\s*\)/)?.[1] ?? null;
    for (const k of ["and", "or"] as const) for (const c of n[k] ?? []) {
      const r = find(c);
      if (r !== null) return r;
    }
    return null;
  };
  return find(base.filters) ?? "";
}

export function formatValue(v: Value): string {
  if (v === undefined || v === null) return "";
  if (v instanceof Date) return v.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  if (Array.isArray(v)) return v.map((x) => formatValue(x)).join(", ");
  if (typeof v === "object") return "";
  return String(v);
}

/** A new .base file for a "database" created from the slash menu. */
export function newBaseYaml(folder: string, columns: string[]): string {
  return YAML.stringify({
    filters: { and: [`file.inFolder("${folder}")`] },
    views: [
      { type: "table", name: "Table", order: ["file.name", ...columns] },
      { type: "cards", name: "Cards", order: ["file.name", ...columns] },
    ],
  });
}
