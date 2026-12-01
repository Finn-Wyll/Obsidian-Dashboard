export type VaultInfo = {
  id: string;
  name: string;
  /** Absolute folder path. */
  path: string;
  lastOpened?: number | null;
};

export type FileEntry = {
  /** Vault-relative path with "/" separators. */
  path: string;
  name: string;
  kind: "file" | "folder";
  mtime: number;
  size: number;
};

export type NoteContent = { path: string; content: string; mtime: number };

export type ToolStatus = {
  /** Path of the official `obsidian` CLI when installed. */
  obsidianCli: string | null;
  /** Path of Obsidian Headless (`ob`) when installed. */
  headless: string | null;
};

export type RunOutput = { stdout: string; stderr: string; code: number | null; timedOut: boolean };

export interface Backend {
  readonly kind: "tauri" | "demo";
  knownVaults(): Promise<VaultInfo[]>;
  pickFolder(title: string): Promise<string | null>;
  pickFiles(title: string): Promise<string[]>;
  openVault(path: string): Promise<VaultInfo>;
  createVault(parent: string, name: string): Promise<VaultInfo>;

  listFiles(root: string): Promise<FileEntry[]>;
  readNotes(root: string): Promise<NoteContent[]>;
  readText(root: string, path: string): Promise<string>;
  /** Returns the new modification time. */
  writeText(root: string, path: string, content: string): Promise<number>;
  writeBinary(root: string, path: string, bytes: Uint8Array): Promise<void>;
  createFolder(root: string, path: string): Promise<void>;
  rename(root: string, from: string, to: string): Promise<void>;
  /** Moves to `<vault>/.trash` and returns the new vault-relative path. */
  trash(root: string, path: string): Promise<string>;
  copyInto(root: string, sourceAbs: string, path: string): Promise<void>;
  readConfig(root: string, name: string): Promise<string | null>;
  /** Writes a file in `.obsidian` (only plain names, e.g. bookmarks.json). */
  writeConfig(root: string, name: string, content: string): Promise<void>;
  /** URL the webview can load for a vault file (images, PDFs). */
  assetUrl(root: string, path: string): string;
  watch(root: string, onChange: (paths: string[]) => void): Promise<() => void>;

  toolStatus(refresh?: boolean): Promise<ToolStatus>;
  obsidianCli(args: string[], cwd?: string): Promise<RunOutput>;
  headless(args: string[]): Promise<RunOutput>;
  openUrl(url: string): Promise<void>;
  /** Hand a file to the user: Save panel on desktop, share sheet on phones, download in a browser. False if cancelled. */
  saveFile(name: string, bytes: Uint8Array, mime: string): Promise<boolean>;

  /** Folder holding user skins (created if missing). */
  skinsDir(): Promise<string | null>;
  listCustomSkins(): Promise<{ id: string; manifest: string; css: string }[]>;
  reveal(path: string): Promise<void>;
}
