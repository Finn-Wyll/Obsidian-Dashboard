import { FolderPlus, FolderSimple, HardDrives, MagnifyingGlass } from "@phosphor-icons/react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { play } from "../lib/skins/registry";
import { useVault } from "../lib/vault/store";
import { Dialog } from "./ui/Dialog";

type Target = { path: string; name: string; depth: number; disabled: boolean; current: boolean };

/** Folders a page or folder can move into, as an indented tree with search. */
export function useMoveTargets(path: string, query: string) {
  const files = useVault((s) => s.files);
  return useMemo(() => {
    const parent = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    const q = query.trim().toLowerCase();
    const folders = files
      .filter((f) => f.kind === "folder" && !f.path.split("/").some((p) => p.startsWith(".")))
      .map((f) => f.path)
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }));
    const all: Target[] = [
      { path: "", name: "Vault root", depth: 0, disabled: parent === "", current: parent === "" },
      ...folders.map((p) => ({
        path: p,
        name: p.split("/").pop()!,
        depth: p.split("/").length,
        disabled: p === parent || p === path || p.startsWith(path + "/"),
        current: p === parent,
      })),
    ];
    const list = q ? all.filter((t) => t.path && t.path.toLowerCase().includes(q)).map((t) => ({ ...t, depth: 0 })) : all;
    const exact = folders.some((f) => f.split("/").pop()!.toLowerCase() === q);
    return { list, canCreate: !!q && !exact, parent };
  }, [files, path, query]);
}

/** Moves `path` into a new folder called `name` (created at the root). */
export async function moveIntoNewFolder(path: string, name: string) {
  const s = useVault.getState();
  const folder = await s.createFolder("", name.trim());
  return s.moveInto(path, folder);
}

export function MoveList({ path, onDone, autoFocus = true }: { path: string; onDone: () => void; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const { list, canCreate } = useMoveTargets(path, q);
  const listRef = useRef<HTMLDivElement>(null);
  const rows = list.length + (canCreate ? 1 : 0);

  useLayoutEffect(() => {
    if (listRef.current) void play("listIn", [...listRef.current.children].slice(0, 14) as HTMLElement[]);
  }, []);
  useLayoutEffect(() => {
    // Start on the first folder you can actually pick.
    const first = list.findIndex((t) => !t.disabled);
    setSel(first < 0 ? 0 : first);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    listRef.current?.querySelector('[data-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const pick = async (i: number) => {
    if (i === list.length && canCreate) {
      onDone();
      await moveIntoNewFolder(path, q);
      return;
    }
    const t = list[i];
    if (!t || t.disabled) return;
    onDone();
    await useVault.getState().moveInto(path, t.path);
  };

  const step = (d: number) => {
    let i = sel;
    for (let n = 0; n < rows; n++) {
      i = (i + d + rows) % rows;
      if (i === list.length || !list[i]?.disabled) break;
    }
    setSel(i);
  };

  return (
    <div className="move-list">
      <label className="move-search">
        <MagnifyingGlass size={16} />
        <input
          autoFocus={autoFocus}
          placeholder="Find or create a folder"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") (e.preventDefault(), step(1));
            else if (e.key === "ArrowUp") (e.preventDefault(), step(-1));
            else if (e.key === "Enter") (e.preventDefault(), void pick(sel));
          }}
        />
      </label>
      <div className="move-rows" ref={listRef} role="listbox" aria-label="Folders">
        {list.map((t, i) => (
          <button
            key={t.path || "/"}
            role="option"
            className="move-row"
            aria-selected={i === sel}
            data-selected={i === sel}
            disabled={t.disabled}
            style={{ paddingLeft: 10 + t.depth * 16 }}
            onMouseMove={() => !t.disabled && setSel(i)}
            onClick={() => void pick(i)}
          >
            {t.path ? <FolderSimple size={17} weight={i === sel ? "fill" : "regular"} /> : <HardDrives size={17} />}
            <span className="name">{t.name}</span>
            {q && t.path.includes("/") && <span className="where">{t.path.slice(0, t.path.lastIndexOf("/"))}</span>}
            {t.current && <span className="where">Current</span>}
          </button>
        ))}
        {canCreate && (
          <button
            className="move-row create"
            data-selected={sel === list.length}
            aria-selected={sel === list.length}
            role="option"
            onMouseMove={() => setSel(list.length)}
            onClick={() => void pick(list.length)}
          >
            <FolderPlus size={17} />
            <span className="name">New folder “{q.trim()}”</span>
          </button>
        )}
        {!list.length && !canCreate && <div className="muted" style={{ padding: 10 }}>No folders yet.</div>}
      </div>
    </div>
  );
}

/** Desktop "Move to…" dialog. */
export function MoveDialog() {
  const path = useVault((s) => s.moving);
  if (!path) return null;
  const close = () => useVault.getState().set({ moving: null });
  const name = path.split("/").pop()!.replace(/\.(md|base)$/i, "");
  return (
    <Dialog onClose={close} label={`Move ${name}`} className="move-dialog">
      <header>
        <h2>
          Move “{name}” to…
        </h2>
      </header>
      <MoveList path={path} onDone={close} />
    </Dialog>
  );
}
