import { shareOrDownload } from "./download";

const config = new Map<string, string>();
// In-memory vault used when the UI runs in a plain browser (development,
// screenshots, tests). Behaves like the native backend, minus the disk.
import type { Backend, FileEntry, VaultInfo } from "./types";
import { DEMO_FILES } from "./demoVault";

const ROOT = "/Demo Vault";
const files = new Map<string, { content: string; mtime: number }>();
const folders = new Set<string>();
const listeners = new Set<(paths: string[]) => void>();
let clock = Date.parse("2026-11-20T09:00:00Z");

function seed() {
  if (files.size) return;
  for (const [path, content] of Object.entries(DEMO_FILES)) {
    files.set(path, { content, mtime: (clock += 60_000) });
    addParents(path);
  }
}
function addParents(path: string) {
  const parts = path.split("/");
  for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join("/"));
}
function emit(paths: string[]) {
  queueMicrotask(() => listeners.forEach((l) => l(paths)));
}
const vault: VaultInfo = { id: "demo", name: "Demo Vault", path: ROOT, lastOpened: clock };

export const demoBackend: Backend = {
  kind: "demo",
  async knownVaults() {
    return [
      vault,
      { id: "work", name: "Work", path: "/Work", lastOpened: clock - 864e5 },
      { id: "uni", name: "University", path: "/University", lastOpened: clock - 5 * 864e5 },
      { id: "recipes", name: "Recipes", path: "/Recipes", lastOpened: clock - 30 * 864e5 },
    ];
  },
  async pickFolder() {
    return null;
  },
  async pickFiles() {
    return [];
  },
  async openVault() {
    seed();
    return vault;
  },
  async createVault(_parent, name) {
    seed();
    return { ...vault, name };
  },
  async listFiles() {
    seed();
    const out: FileEntry[] = [];
    for (const f of folders) out.push({ path: f, name: f.split("/").pop()!, kind: "folder", mtime: 0, size: 0 });
    for (const [path, f] of files)
      out.push({ path, name: path.split("/").pop()!, kind: "file", mtime: f.mtime, size: f.content.length });
    return out.filter((e) => !e.path.split("/").some((p) => p.startsWith(".")));
  },
  async readNotes() {
    seed();
    return [...files]
      .filter(([p]) => /\.(md|base)$/i.test(p) && !p.startsWith("."))
      .map(([path, f]) => ({ path, content: f.content, mtime: f.mtime }));
  },
  async readText(_root, path) {
    const f = files.get(path);
    if (!f) throw new Error(`Not found: ${path}`);
    return f.content;
  },
  async writeText(_root, path, content) {
    const mtime = (clock += 1000);
    files.set(path, { content, mtime });
    addParents(path);
    return mtime;
  },
  saveFile: (name, bytes, mime) => shareOrDownload(name, bytes, mime),
  async writeBinary(_root, path) {
    files.set(path, { content: "", mtime: (clock += 1000) });
    addParents(path);
  },
  async createFolder(_root, path) {
    folders.add(path);
    addParents(path);
  },
  async rename(_root, from, to) {
    if (files.has(to) || (folders.has(to) && from.toLowerCase() !== to.toLowerCase())) throw new Error(`“${to}” already exists.`);
    if (files.has(from)) {
      files.set(to, files.get(from)!);
      files.delete(from);
    } else {
      for (const f of [...folders]) {
        if (f === from || f.startsWith(from + "/")) {
          folders.delete(f);
          folders.add(to + f.slice(from.length));
        }
      }
      for (const [p, v] of [...files]) {
        if (p.startsWith(from + "/")) {
          files.delete(p);
          files.set(to + p.slice(from.length), v);
        }
      }
    }
    addParents(to);
  },
  async trash(_root, path) {
    const dest = ".trash/" + path.split("/").pop();
    await demoBackend.rename(ROOT, path, dest);
    return dest;
  },
  async copyInto() {},
  async writeConfig(_root, name, content) {
    config.set(name, content);
  },
  async readConfig(_root, name) {
    if (config.has(name)) return config.get(name)!;
    if (name === "graph.json")
      return JSON.stringify({
        colorGroups: [
          { query: "path:Projects", color: { a: 1, rgb: 0x3478f6 } },
          { query: "tag:#reading", color: { a: 1, rgb: 0x2fa86b } },
        ],
      });
    if (name === "daily-notes.json") return JSON.stringify({ folder: "Journal/Daily", format: "YYYY-MM-DD", template: "Templates/Daily" });
    return null;
  },
  assetUrl(_root, path) {
    return `https://picsum.photos/seed/${encodeURIComponent(path)}/1200/700`;
  },
  async watch(_root, onChange) {
    listeners.add(onChange);
    return () => listeners.delete(onChange);
  },
  async toolStatus() {
    return { obsidianCli: null, headless: null };
  },
  async obsidianCli() {
    return { stdout: "", stderr: "Not available in the browser preview", code: 1, timedOut: false };
  },
  async headless() {
    return { stdout: "", stderr: "Not available in the browser preview", code: 1, timedOut: false };
  },
  async openUrl(url) {
    window.open(url, "_blank");
  },
  async skinsDir() {
    return null;
  },
  async listCustomSkins() {
    return [];
  },
  async reveal() {},
};

// Exposed for tests that simulate edits made in Obsidian.
export function demoExternalWrite(path: string, content: string) {
  files.set(path, { content, mtime: (clock += 1000) });
  emit([path]);
}
