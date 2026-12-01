// Quick capture: add a line to today's note without opening the app's main
// window (the capture panel has no vault loaded, so this talks to the backend
// directly and resolves Obsidian's settings itself).
import { backend } from "../backend";
import { dailyConfig, dailyPath, formatDate, renderTemplate, templatesConfig } from "./periodic";

/** How a captured line is written: a timestamped bullet, or a to-do. */
export function captureLines(text: string, task: boolean, now = new Date()): string {
  const lines = text.replace(/\r\n?/g, "\n").trim().split("\n");
  if (task) return lines.filter((l) => l.trim()).map((l) => `- [ ] ${l.trim()}`).join("\n");
  const [first, ...rest] = lines;
  return [`- ${formatDate(now, "HH:mm")} ${first.trim()}`, ...rest.map((l) => `  ${l}`)].join("\n");
}

/** Appends to today's daily note in `root` (creating it from the daily template). Returns its path. */
export async function captureToDaily(root: string, text: string, task: boolean): Promise<string> {
  const cfg = dailyConfig(await backend.readConfig(root, "daily-notes.json").catch(() => null));
  const path = dailyPath(cfg, new Date());
  let content = await backend.readText(root, path).catch(() => null);
  if (content === null) {
    content = "";
    if (cfg.template) {
      const tpl = await backend.readText(root, `${cfg.template}.md`).catch(() => null);
      if (tpl !== null) {
        const tcfg = templatesConfig(await backend.readConfig(root, "templates.json").catch(() => null));
        content = renderTemplate(tpl, path.split("/").pop()!.replace(/\.md$/i, ""), tcfg);
      }
    }
  }
  const body = content.replace(/\s+$/, "");
  await backend.writeText(root, path, (body ? body + "\n" : "") + captureLines(text, task) + "\n");
  return path;
}
