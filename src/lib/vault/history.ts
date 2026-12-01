// Page history: earlier versions of each page, kept on this device in
// IndexedDB (not in the vault, so nothing extra syncs to Obsidian). While you
// edit, the version from before the edit is saved at most every 10 minutes.
import { moveListeners, useVault } from "./store";

export type Version = { id?: number; vault: string; path: string; time: number; content: string };

const DB = "inkwell-history";
const STORE = "versions";
const GAP = 10 * 60 * 1000;
const KEEP = 60;

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const s = req.result.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
      s.createIndex("note", ["vault", "path"]);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function all(vault: string, path: string): Promise<Version[]> {
  return db().then(
    (d) =>
      new Promise((resolve, reject) => {
        const req = d.transaction(STORE).objectStore(STORE).index("note").getAll([vault, path]);
        req.onsuccess = () => resolve((req.result as Version[]).sort((a, b) => b.time - a.time));
        req.onerror = () => reject(req.error);
      }),
  );
}

/** Versions of a page, newest first. */
export async function listVersions(path: string): Promise<Version[]> {
  const v = useVault.getState().vault;
  if (!v) return [];
  try {
    return await all(v.path, path);
  } catch {
    return [];
  }
}

const lastSaved = new Map<string, number>();

async function snapshot(vault: string, path: string, content: string) {
  const key = `${vault}\u0000${path}`;
  const now = Date.now();
  if (now - (lastSaved.get(key) ?? 0) < GAP) return;
  lastSaved.set(key, now);
  try {
    const existing = await all(vault, path);
    if (existing[0]?.content === content) return;
    const d = await db();
    const tx = d.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    store.add({ vault, path, time: now, content } satisfies Version);
    // Keep the newest versions only.
    for (const old of existing.slice(KEEP - 1)) if (old.id !== undefined) store.delete(old.id);
  } catch {
    /* history is best effort; editing never waits on it */
  }
}

// Whenever a page's text changes, keep the version from before the change.
useVault.subscribe((s, prev) => {
  if (!s.vault || s.vault !== prev.vault || s.notes === prev.notes || typeof indexedDB === "undefined") return;
  for (const [path, note] of Object.entries(s.notes)) {
    const before = prev.notes[path];
    if (before && before.content !== note.content && before.content.trim()) void snapshot(s.vault.path, path, before.content);
  }
});

// History follows pages when they are moved or renamed.
moveListeners.add((moved) => {
  const v = useVault.getState().vault;
  if (!v || typeof indexedDB === "undefined") return;
  void db().then((d) => {
    const store = d.transaction(STORE, "readwrite").objectStore(STORE);
    store.openCursor().onsuccess = (e) => {
      const cur = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
      if (!cur) return;
      const row = cur.value as Version;
      const to = row.vault === v.path ? moved(row.path) : row.path;
      if (to !== row.path) cur.update({ ...row, path: to });
      cur.continue();
    };
  });
});

/** Puts an earlier version back (the current text becomes a version itself, so this can be undone). */
export async function restoreVersion(path: string, content: string) {
  const s = useVault.getState();
  const v = s.vault;
  if (!v) return;
  const current = s.notes[path]?.content;
  if (current !== undefined) {
    lastSaved.delete(`${v.path}\u0000${path}`);
    await snapshot(v.path, path, current);
  }
  await s.saveNote(path, content);
  // Remount the editor with the restored text.
  const ev = useVault.getState().externalVersion;
  useVault.getState().set({ externalVersion: { ...ev, [path]: (ev[path] ?? 0) + 1 } });
}

/** Line-level comparison for the preview: which lines of `a` are not in `b`. */
export function changedLines(a: string, b: string): Set<number> {
  const A = a.split("\n");
  const B = b.split("\n");
  if (A.length * B.length > 4_000_000) return new Set();
  // Longest common subsequence over lines.
  const dp: Uint16Array[] = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--)
    for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = new Set<number>();
  let i = 0;
  let j = 0;
  while (i < A.length) {
    if (j < B.length && A[i] === B[j]) (i++, j++);
    else if (j < B.length && dp[i][j + 1] >= dp[i + 1][j]) j++;
    else out.add(i++);
  }
  return out;
}
