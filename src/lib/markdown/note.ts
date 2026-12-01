// Whole-note conversion: frontmatter (properties) + body blocks.
import YAML from "yaml";
import type { Block } from "./model";
import { markdownToBlocks } from "./parse";
import { blocksToMarkdown, trimTrailingEmpty } from "./serialize";

export type PropertyValue = string | number | boolean | null | string[];
export type Properties = Record<string, PropertyValue>;

export type ParsedNote = {
  /** Frontmatter exactly as written, without the --- fences ("" if none). */
  frontmatterRaw: string;
  properties: Properties;
  /** True when the YAML was present but invalid; we then never rewrite it. */
  frontmatterInvalid: boolean;
  body: string;
  blocks: Block[];
};

const FM_RE = /^---\r?\n([\s\S]*?)\r?\n?---[ \t]*(?:\r?\n|$)/;

export function splitFrontmatter(text: string): { raw: string; body: string; present: boolean } {
  const m = text.match(FM_RE);
  if (!m) return { raw: "", body: text, present: false };
  return { raw: m[1], body: text.slice(m[0].length), present: true };
}

export function parseProperties(raw: string): { properties: Properties; invalid: boolean } {
  if (!raw.trim()) return { properties: {}, invalid: false };
  try {
    const data = YAML.parse(raw);
    if (data && typeof data === "object" && !Array.isArray(data)) {
      const out: Properties = {};
      for (const [k, v] of Object.entries(data)) out[k] = normaliseValue(v);
      return { properties: out, invalid: false };
    }
    return { properties: {}, invalid: true };
  } catch {
    return { properties: {}, invalid: true };
  }
}

function normaliseValue(v: unknown): PropertyValue {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) return v.map((x) => (x === null ? "" : String(x)));
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  return JSON.stringify(v);
}

export function parseNote(text: string): ParsedNote {
  const { raw, body } = splitFrontmatter(text);
  const { properties, invalid } = parseProperties(raw);
  return {
    frontmatterRaw: raw,
    properties,
    frontmatterInvalid: invalid,
    body,
    blocks: markdownToBlocks(body),
  };
}

/** Write properties back, keeping the original document (comments, order) where possible. */
export function stringifyProperties(previousRaw: string, properties: Properties): string {
  if (!Object.keys(properties).length) return "";
  let doc: YAML.Document;
  try {
    doc = YAML.parseDocument(previousRaw || "");
    if (!doc.contents || !YAML.isMap(doc.contents)) doc = new YAML.Document({});
  } catch {
    doc = new YAML.Document({});
  }
  const map = doc.contents as YAML.YAMLMap;
  for (const item of [...map.items]) {
    const key = String((item.key as YAML.Scalar)?.value ?? item.key);
    if (!(key in properties)) map.delete(key);
  }
  for (const [k, v] of Object.entries(properties)) {
    const current = doc.get(k);
    const currentJs = YAML.isNode(current) ? current.toJSON() : current;
    if (JSON.stringify(normaliseValue(currentJs)) !== JSON.stringify(v)) doc.set(k, v);
  }
  // Keep the order the properties are given in (they can be reordered in the panel).
  const order = Object.keys(properties);
  const keyOf = (item: YAML.Pair) => String((item.key as YAML.Scalar)?.value ?? item.key);
  map.items.sort((a, b) => order.indexOf(keyOf(a as YAML.Pair)) - order.indexOf(keyOf(b as YAML.Pair)));
  return doc.toString({ lineWidth: 0 }).replace(/\n$/, "");
}

/** Renames a property, keeping its place and value. */
export function renameProperty(properties: Properties, from: string, to: string): Properties {
  const name = to.replace(/:/g, "").trim();
  if (!name || name === from || name in properties) return properties;
  return Object.fromEntries(Object.entries(properties).map(([k, v]) => [k === from ? name : k, v]));
}

/** Moves a property to a new position. */
export function moveProperty(properties: Properties, key: string, to: number): Properties {
  const entries = Object.entries(properties);
  const from = entries.findIndex(([k]) => k === key);
  if (from < 0) return properties;
  const [item] = entries.splice(from, 1);
  entries.splice(Math.max(0, Math.min(entries.length, to)), 0, item);
  return Object.fromEntries(entries);
}

export function serializeNote(frontmatterRaw: string, blocks: Block[]): string {
  const body = blocksToMarkdown(trimTrailingEmpty(blocks));
  const fm = frontmatterRaw.trim() ? `---\n${frontmatterRaw.replace(/\n$/, "")}\n---\n` : "";
  return fm + body + (body ? "\n" : "");
}

export function serializeBody(blocks: Block[]): string {
  return blocksToMarkdown(trimTrailingEmpty(blocks));
}
