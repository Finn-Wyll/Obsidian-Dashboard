import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import type { Backend, FileEntry, NoteContent, RunOutput, ToolStatus, VaultInfo } from "./types";
import { isTouchDevice } from "../platform";
import { shareOrDownload } from "./download";

type Folder = { path: string; name: string };

function join(root: string, path: string) {
  const sep = root.includes("\\") && !root.includes("/") ? "\\" : "/";
  return root.replace(/[\\/]+$/, "") + sep + path.split("/").join(sep);
}

export const tauriBackend: Backend = {
  kind: "tauri",
  async knownVaults() {
    const own = await invoke<VaultInfo[]>("known_vaults");
    if (!isTouchDevice) return own;
    // iOS: folders picked earlier (e.g. iCloud Drive > Obsidian > My Vault).
    const picked = await invoke<Folder[]>("plugin:folder-access|restore").catch(() => [] as Folder[]);
    const all = [...picked.map((f) => ({ id: f.path, name: f.name, path: f.path })), ...own];
    return all.filter((v, i) => all.findIndex((x) => x.path === v.path) === i);
  },
  async pickFolder(title) {
    if (isTouchDevice) {
      const f = await invoke<Folder | null>("plugin:folder-access|pick");
      return f?.path ?? null;
    }
    const r = await open({ directory: true, multiple: false, title });
    return typeof r === "string" ? r : null;
  },
  async pickFiles(title) {
    const r = await open({ directory: false, multiple: true, title });
    if (!r) return [];
    return Array.isArray(r) ? r : [r];
  },
  openVault: (path) => invoke<VaultInfo>("open_vault", { path }),
  async createVault(parent, name) {
    if (!isTouchDevice) return invoke<VaultInfo>("create_vault", { parent, name });
    // iPhone/iPad: Obsidian only sees vaults in its own folders, so create it
    // where the user chooses (e.g. iCloud Drive > Obsidian).
    let where = parent;
    let picked: Folder | null = null;
    if (!where) {
      picked = await invoke<Folder | null>("plugin:folder-access|pick");
      if (!picked) throw new Error("Choose where to create the vault, for example iCloud Drive, Obsidian.");
      where = picked.path;
    }
    const v = await invoke<VaultInfo>("create_vault", { parent: where, name });
    await invoke("plugin:folder-access|remember", { path: v.path });
    // The location itself isn't a vault; only keep access to the new one.
    if (picked) await invoke("plugin:folder-access|forget", { path: picked.path }).catch(() => {});
    return v;
  },
  listFiles: (root) => invoke<FileEntry[]>("list_files", { root }),
  readNotes: (root) => invoke<NoteContent[]>("read_notes", { root }),
  readText: (root, path) => invoke<string>("read_text", { root, path }),
  writeText: (root, path, content) => invoke<number>("write_text", { root, path, content }),
  writeBinary: (root, path, bytes) => invoke("write_binary", { root, path, bytes: Array.from(bytes) }),
  createFolder: (root, path) => invoke("create_folder", { root, path }),
  rename: (root, from, to) => invoke("rename_path", { root, from, to }),
  trash: (root, path) => invoke<string>("trash_path", { root, path }),
  copyInto: (root, source, path) => invoke("copy_into", { root, source, path }),
  readConfig: (root, name) => invoke<string | null>("read_config", { root, name }),
  writeConfig: (root, name, content) => invoke("write_config", { root, name, content }),
  assetUrl: (root, path) => convertFileSrc(join(root, path)),
  async watch(root, onChange) {
    const unlisten = await listen<string[]>("vault-changed", (e) => onChange(e.payload));
    await invoke("watch_vault", { root });
    return unlisten;
  },
  toolStatus: (refresh = false) => invoke<ToolStatus>("tool_status", { refresh }),
  obsidianCli: (args, cwd) => invoke<RunOutput>("obsidian_cli", { args, cwd: cwd ?? null }),
  headless: (args) => invoke<RunOutput>("headless_cli", { args }),
  openUrl: (url) => invoke("open_url", { url }),
  skinsDir: () => invoke<string>("skins_dir"),
  listCustomSkins: () => invoke<{ id: string; manifest: string; css: string }[]>("list_custom_skins"),
  reveal: (path) => invoke("reveal", { path }),
  saveFile: (name, bytes, mime) =>
    isTouchDevice ? shareOrDownload(name, bytes, mime) : invoke<boolean>("save_export", { name, bytes: Array.from(bytes) }),
};
