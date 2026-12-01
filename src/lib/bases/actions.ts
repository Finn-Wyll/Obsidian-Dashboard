// Making and changing databases in the vault.
import { backend } from "../backend";
import { parseNote, splitFrontmatter, stringifyProperties, type PropertyValue } from "../markdown/note";
import { newPageFromTemplate, templatesNow } from "../vault/daily";
import { useVault } from "../vault/store";
import { newBase, seedFor, sourceOf, type Layout, type Source } from "./builder";
import { parseBase, targetFolder } from "./base";

const join = (...p: string[]) => p.filter(Boolean).join("/");

/** Writes a new .base file (making the source folder if it's new) and returns its path. */
export async function createDatabase(opts: { name: string; saveIn: string; source: Source; columns: string[]; layout: Layout }) {
  const s = useVault.getState();
  const v = s.vault;
  if (!v) throw new Error("No vault is open.");
  const src = opts.source;
  if (src.kind === "folder" && src.folder && !s.files.some((f) => f.kind === "folder" && f.path === src.folder)) {
    await backend.createFolder(v.path, src.folder);
  }
  const taken = new Set(s.files.map((f) => f.path.toLowerCase()));
  const clean = (opts.name.trim() || "Database").replace(/[\\/:*?"<>|#^[\]]/g, " ").trim();
  let name = clean;
  for (let i = 2; taken.has(join(opts.saveIn, name + ".base").toLowerCase()); i++) name = `${clean} ${i}`;
  const path = join(opts.saveIn, name + ".base");
  const text = newBase(opts);
  await backend.writeText(v.path, path, text);
  await s.refreshFiles();
  useVault.setState((st) => ({ notes: { ...st.notes, [path]: { path, content: text, mtime: Date.now(), links: [], tags: [] } } }));
  return path;
}

/** Saves a changed .base file. */
export async function saveBase(path: string, text: string) {
  await useVault.getState().saveNote(path, text);
}

/**
 * A new page that belongs in the database: in its folder, with the tag or
 * property its source asks for, and from the matching template when there
 * is one (a "type: person" database uses the Person template).
 */
export async function newRow(basePath: string): Promise<string> {
  const s = useVault.getState();
  const text = s.notes[basePath]?.content ?? "";
  const base = parseBase(text);
  const source = sourceOf(base.filters);
  const folder = source.kind === "folder" ? source.folder : targetFolder(base) || (basePath.includes("/") ? basePath.slice(0, basePath.lastIndexOf("/")) : "");
  const seed = seedFor(source);
  const wanted = source.kind === "property" ? source.value : source.kind === "tag" ? source.tag : "";
  const template = wanted ? templatesNow().find((t) => t.split("/").pop()!.replace(/\.md$/i, "").toLowerCase() === wanted.toLowerCase()) : undefined;
  const name = wanted ? `New ${wanted.toLowerCase()}` : "Untitled";
  let path: string;
  if (template) path = await newPageFromTemplate(template, folder, name, false);
  else path = await s.createNote(folder, name, "");
  if (Object.keys(seed).length) await addProperties(path, seed);
  return path;
}

/** Adds properties a page doesn't have yet (and adds to lists like tags). */
async function addProperties(path: string, add: Record<string, PropertyValue>) {
  const s = useVault.getState();
  const content = s.notes[path]?.content ?? "";
  const { raw, body } = splitFrontmatter(content);
  const props = { ...parseNote(content).properties };
  for (const [k, v] of Object.entries(add)) {
    const cur = props[k];
    if (Array.isArray(v)) props[k] = [...new Set([...(Array.isArray(cur) ? cur : cur ? [String(cur)] : []), ...v])];
    else if (cur === undefined || cur === null || cur === "") props[k] = v;
  }
  const next = stringifyProperties(raw, props);
  await s.saveNote(path, `---\n${next.replace(/\n$/, "")}\n---\n${body}`);
}

export const LAYOUTS: { id: Layout; label: string }[] = [
  { id: "table", label: "Table" },
  { id: "cards", label: "Cards" },
  { id: "list", label: "List" },
];
