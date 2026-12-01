// Today's note and templates, on top of the vault store.
import { backend } from "../backend";
import { markdownToBlocks } from "../markdown/parse";
import { splitFrontmatter } from "../markdown/note";
import { dailyConfig, dailyPath, renderTemplate, templatesConfig, type TemplatesConfig } from "./periodic";
import { useVault } from "./store";
import { isTemplatePath, setTemplateFolder, templateFolder } from "./templateFolder";

const parentOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const nameOf = (p: string) => p.split("/").pop()!.replace(/\.md$/i, "");

export async function readJson(name: string) {
  const v = useVault.getState().vault;
  return v ? backend.readConfig(v.path, name).catch(() => null) : null;
}

export async function getTemplatesConfig(): Promise<TemplatesConfig> {
  return templatesConfig(await readJson("templates.json"));
}

/** Template pages in the vault's Templates folder (Settings > Templates in Obsidian). */
export async function listTemplates(): Promise<string[]> {
  await refreshTemplateConfig();
  return templatesNow();
}

/** Finds a template the way Obsidian does: an exact path, else a page of that name. */
export function resolveTemplate(ref: string): string | null {
  if (!ref) return null;
  const files = useVault.getState().files.filter((f) => f.kind === "file").map((f) => f.path);
  const want = ref.replace(/\.md$/i, "").toLowerCase();
  return files.find((p) => p.toLowerCase() === want + ".md") ?? files.find((p) => nameOf(p).toLowerCase() === want.split("/").pop()) ?? null;
}

async function templateText(path: string, title: string) {
  const s = useVault.getState();
  const raw = s.notes[path]?.content ?? (await backend.readText(s.vault!.path, path));
  return renderTemplate(raw, title, await getTemplatesConfig());
}

/** Opens today's daily note, creating it (from the daily template) if needed. */
export async function openDailyNote(date = new Date()) {
  const s = useVault.getState();
  if (!s.vault) return;
  const cfg = dailyConfig(await readJson("daily-notes.json"));
  const path = dailyPath(cfg, date);
  const existing = s.files.find((f) => f.path.toLowerCase() === path.toLowerCase());
  if (existing) return s.navigate({ kind: "note", path: existing.path });
  const tpl = resolveTemplate(cfg.template);
  const content = tpl ? await templateText(tpl, nameOf(path)) : "";
  const created = await s.createNote(parentOf(path), nameOf(path), content);
  s.navigate({ kind: "note", path: created });
}

/** Path of today's daily note, creating it (from the daily template) if needed, without opening it. */
export async function ensureDailyNote(date = new Date()): Promise<string> {
  const s = useVault.getState();
  const cfg = dailyConfig(await readJson("daily-notes.json"));
  const path = dailyPath(cfg, date);
  const existing = s.files.find((f) => f.path.toLowerCase() === path.toLowerCase());
  if (existing) return existing.path;
  const tpl = resolveTemplate(cfg.template);
  const content = tpl ? await templateText(tpl, nameOf(path)) : "";
  return s.createNote(parentOf(path), nameOf(path), content);
}

/** Where today's note lives (or would), without creating it. */
export async function dailyNotePath(date = new Date()): Promise<string> {
  return dailyPath(dailyConfig(await readJson("daily-notes.json")), date);
}

/** Adds lines to the end of today's note (quick capture, new tasks). */
export async function appendToDaily(text: string) {
  const s = useVault.getState();
  const path = await ensureDailyNote();
  const current = s.notes[path]?.content ?? (await backend.readText(s.vault!.path, path));
  const body = current.replace(/\s+$/, "");
  await s.saveNote(path, (body ? body + "\n" : "") + text.replace(/\s+$/, "") + "\n");
  return path;
}

/** New page filled from a template; the {{title}} is the new page's name. */
export async function newPageFromTemplate(template: string, folder: string, name = "Untitled", open = true) {
  const s = useVault.getState();
  const created = await s.createNote(folder, name, "");
  const content = await templateText(template, nameOf(created));
  await s.saveNote(created, content);
  if (open) s.navigate({ kind: "note", path: created });
  return created;
}

/** Template body as editor blocks, for inserting into the open page. */
export async function templateBlocks(template: string, intoPath: string) {
  const text = await templateText(template, nameOf(intoPath));
  return markdownToBlocks(splitFrontmatter(text).body);
}

/** Templates folder, kept in sync with the vault so menus can list templates without waiting. */
export async function refreshTemplateConfig() {
  setTemplateFolder((await getTemplatesConfig()).folder);
}
export function templatesNow(): string[] {
  return useVault
    .getState()
    .files.filter((f) => f.kind === "file" && /\.md$/i.test(f.path) && isTemplatePath(f.path) && f.path !== templateFolder())
    .map((f) => f.path)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}
export const templateName = nameOf;

// Re-read the Templates setting whenever a vault opens.
useVault.subscribe((s, prev) => {
  if (s.vault && s.vault !== prev.vault) void refreshTemplateConfig();
});
