// Backend for the native iPhone app. The app (SwiftUI) owns the vault folder
// and its iCloud permissions; this engine page asks it for every file
// operation over WebKit's message bridge and gets the answer as a promise.
import type { Backend, FileEntry, NoteContent, RunOutput, ToolStatus, VaultInfo } from "./types";
import { shareOrDownload } from "./download";

type Bridge = { postMessage(body: unknown): Promise<unknown> };

function bridge(): Bridge {
  const h = (window as unknown as { webkit?: { messageHandlers?: Record<string, Bridge> } }).webkit?.messageHandlers?.fs;
  if (!h) throw new Error("Native bridge unavailable");
  return h;
}

/** True inside the native iPhone app's engine page. */
export const isNativeApp =
  typeof window !== "undefined" && !!(window as unknown as { webkit?: { messageHandlers?: Record<string, unknown> } }).webkit?.messageHandlers?.fs;

async function fs<T>(method: string, args: Record<string, unknown> = {}): Promise<T> {
  return (await bridge().postMessage({ method, args })) as T;
}

function toBase64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Tells the native app something happened (page to open, toast, ready). */
export function nativeEvent(body: Record<string, unknown>) {
  const h = (window as unknown as { webkit?: { messageHandlers?: Record<string, { postMessage(b: unknown): void }> } }).webkit?.messageHandlers?.events;
  h?.postMessage(body);
}

const NONE: ToolStatus = { obsidianCli: null, headless: null };
const unsupported: RunOutput = { stdout: "", stderr: "Not available on iPhone", code: 1, timedOut: false };

export const nativeBackend: Backend = {
  kind: "tauri",
  knownVaults: async () => [],
  pickFolder: async () => null,
  pickFiles: async () => [],
  openVault: (path) => fs<VaultInfo>("openVault", { path }),
  createVault: async () => {
    throw new Error("Create vaults from the Vaults screen.");
  },
  listFiles: () => fs<FileEntry[]>("listFiles"),
  readNotes: () => fs<NoteContent[]>("readNotes"),
  readText: (_root, path) => fs<string>("readText", { path }),
  writeText: (_root, path, content) => fs<number>("writeText", { path, content }),
  writeBinary: (_root, path, bytes) => fs<void>("writeBinary", { path, base64: toBase64(bytes) }),
  createFolder: (_root, path) => fs<void>("createFolder", { path }),
  rename: (_root, from, to) => fs<void>("rename", { from, to }),
  trash: (_root, path) => fs<string>("trash", { path }),
  copyInto: async () => {
    throw new Error("Not available on iPhone");
  },
  readConfig: (_root, name) => fs<string | null>("readConfig", { name }),
  writeConfig: (_root, name, content) => fs<void>("writeConfig", { name, content }),
  // Attachments are served to the page by the app (images, PDFs).
  assetUrl: (_root, path) => `inkwell-vault://f/${path.split("/").map(encodeURIComponent).join("/")}`,
  // iOS gives no file watcher for other apps' folders; the app rescans when it comes back.
  watch: async () => () => {},
  toolStatus: async () => NONE,
  obsidianCli: async () => unsupported,
  headless: async () => unsupported,
  openUrl: async (url) => nativeEvent({ type: "openURL", url }),
  skinsDir: async () => null,
  listCustomSkins: async () => [],
  reveal: async () => {},
  saveFile: async (name, bytes, mime) => {
    try {
      await fs<void>("share", { name, base64: toBase64(bytes), mime });
      return true;
    } catch {
      return shareOrDownload(name, bytes, mime);
    }
  },
};
