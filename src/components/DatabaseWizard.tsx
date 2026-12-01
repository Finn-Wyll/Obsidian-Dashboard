// "New database": one screen, top to bottom in the order you think about it.
// What pages (a folder you already have, a tag, or a kind of page such as
// type: person), a live preview of what that picks up, which of their
// properties become columns, and how it looks. It writes an ordinary
// Obsidian .base file.
import { Cards, Database, FolderSimple, ListBullets, Sliders, Table as TableIcon, Tag as TagIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { create } from "zustand";
import { createDatabase } from "../lib/bases/actions";
import { columnsFor, describeSource, pagesFor, type Layout, type Source } from "../lib/bases/builder";
import { isTemplatePath } from "../lib/vault/templateFolder";
import { propertyIndex } from "../lib/vault/query";
import { useVault } from "../lib/vault/store";
import { Dialog } from "./ui/Dialog";

type Request = { folder: string; source?: Source; onCreated?: (path: string) => void };
export const useDatabaseWizard = create<{ request: Request | null }>(() => ({ request: null }));
export const openDatabaseWizard = (r: Request) => useDatabaseWizard.setState({ request: r });

const KINDS = [
  { id: "folder", label: "A folder", icon: FolderSimple },
  { id: "tag", label: "A tag", icon: TagIcon },
  { id: "property", label: "A property", icon: Sliders },
  { id: "all", label: "Every page", icon: Database },
] as const;

const LAYOUTS: { id: Layout; label: string; icon: typeof TableIcon }[] = [
  { id: "table", label: "Table", icon: TableIcon },
  { id: "cards", label: "Cards", icon: Cards },
  { id: "list", label: "List", icon: ListBullets },
];

export function DatabaseWizard() {
  const request = useDatabaseWizard((w) => w.request)!;
  const close = () => useDatabaseWizard.setState({ request: null });
  const notes = useVault((s) => s.notes);
  const files = useVault((s) => s.files);

  const pages = useMemo(() => Object.values(notes).filter((n) => /\.md$/i.test(n.path) && !isTemplatePath(n.path)), [notes]);
  const folders = useMemo(
    () => files.filter((f) => f.kind === "folder" && !f.path.split("/").some((p) => p.startsWith(".")) && !isTemplatePath(f.path)).map((f) => f.path).sort(),
    [files],
  );
  const tags = useMemo(() => {
    const c = new Map<string, number>();
    for (const n of pages) for (const t of n.tags) c.set(t, (c.get(t) ?? 0) + 1);
    return [...c].sort((a, b) => b[1] - a[1]);
  }, [pages]);
  const props = useMemo(() => propertyIndex(pages).filter((p) => !/^(tags|aliases|cssclasses|position)$/i.test(p.key)), [pages]);

  const [source, setSource] = useState<Source>(
    request.source ?? (request.folder ? { kind: "folder", folder: request.folder, subfolders: true } : folders.length ? { kind: "folder", folder: folders[0], subfolders: true } : { kind: "all" }),
  );
  const [newFolder, setNewFolder] = useState("");
  const [name, setName] = useState("");
  const [layout, setLayout] = useState<Layout>("table");
  const [busy, setBusy] = useState(false);

  const matched = useMemo(() => pagesFor(source, pages), [source, pages]);
  const columns = useMemo(() => columnsFor(matched), [matched]);
  // Most-used properties start ticked (up to four).
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const chosen = picked ?? new Set(columns.filter((c) => c.type !== "file").slice(0, 4).map((c) => c.id));

  const setKind = (kind: Source["kind"]) => {
    setPicked(null);
    if (kind === "folder") setSource({ kind, folder: folders[0] ?? "", subfolders: true });
    else if (kind === "tag") setSource({ kind, tag: tags[0]?.[0] ?? "" });
    else if (kind === "property") setSource({ kind, key: props[0]?.key ?? "", value: props[0]?.values[0]?.value ?? "" });
    else setSource({ kind: "all" });
  };

  const suggestedName =
    source.kind === "folder" ? source.folder.split("/").pop() || "Database"
    : source.kind === "tag" ? source.tag.charAt(0).toUpperCase() + source.tag.slice(1)
    : source.kind === "property" && source.value ? (source.value.charAt(0).toUpperCase() + source.value.slice(1)).replace(/([^s])$/, "$1s")
    : "Database";

  const create = async () => {
    setBusy(true);
    try {
      const src: Source = source.kind === "folder" && newFolder.trim() ? { kind: "folder", folder: newFolder.trim().replace(/^\/+|\/+$/g, ""), subfolders: true } : source;
      const saveIn = src.kind === "folder" ? src.folder.split("/").slice(0, -1).join("/") : request.folder;
      const path = await createDatabase({ name: name.trim() || suggestedName, saveIn, source: src, columns: [...chosen], layout });
      close();
      if (request.onCreated) request.onCreated(path);
      else useVault.getState().navigate({ kind: "note", path });
    } catch (e) {
      useVault.getState().toast({ message: String(e), tone: "error" });
      setBusy(false);
    }
  };

  const propInfo = source.kind === "property" ? props.find((p) => p.key === source.key) : undefined;

  return (
    <Dialog onClose={close} label="New database" className="db-wizard">
      <header className="db-head">
        <Database size={20} weight="duotone" />
        <input className="db-name" autoFocus placeholder={suggestedName} value={name} onChange={(e) => setName(e.target.value)} aria-label="Database name" />
      </header>

      <section className="db-step">
        <h3>Show pages from</h3>
        <div className="db-segment" role="radiogroup" aria-label="Show pages from">
          {KINDS.map((k) => (
            <button key={k.id} role="radio" aria-checked={source.kind === k.id} onClick={() => setKind(k.id)}>
              <k.icon size={16} weight={source.kind === k.id ? "fill" : "regular"} /> {k.label}
            </button>
          ))}
        </div>

        {source.kind === "folder" && (
          <div className="db-fields">
            <select
              value={newFolder ? "__new" : source.folder}
              onChange={(e) => {
                setPicked(null);
                if (e.target.value === "__new") setNewFolder("New database");
                else {
                  setNewFolder("");
                  setSource({ ...source, folder: e.target.value });
                }
              }}
              aria-label="Folder"
            >
              {folders.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
              <option value="__new">New folder…</option>
            </select>
            {newFolder ? (
              <input value={newFolder} onChange={(e) => setNewFolder(e.target.value)} placeholder="Folder name" aria-label="New folder name" />
            ) : (
              <label className="db-check">
                <input type="checkbox" checked={source.subfolders} onChange={(e) => setSource({ ...source, subfolders: e.target.checked })} /> Include subfolders
              </label>
            )}
          </div>
        )}
        {source.kind === "tag" && (
          <div className="db-fields">
            <select value={source.tag} onChange={(e) => (setPicked(null), setSource({ kind: "tag", tag: e.target.value }))} aria-label="Tag">
              {tags.map(([t, n]) => (
                <option key={t} value={t}>
                  #{t} ({n})
                </option>
              ))}
            </select>
          </div>
        )}
        {source.kind === "property" && (
          <div className="db-fields">
            <select
              value={source.key}
              onChange={(e) => {
                setPicked(null);
                const p = props.find((x) => x.key === e.target.value);
                setSource({ kind: "property", key: e.target.value, value: p?.values[0]?.value ?? "" });
              }}
              aria-label="Property"
            >
              {props.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.key} ({p.count})
                </option>
              ))}
            </select>
            <span className="db-op">is</span>
            <select value={source.value} onChange={(e) => (setPicked(null), setSource({ ...source, value: e.target.value }))} aria-label="Value">
              <option value="">anything (has it)</option>
              {propInfo?.values.map((v) => (
                <option key={v.value} value={v.value}>
                  {v.value} ({v.count})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="db-preview" aria-live="polite">
          <strong>
            {newFolder ? "A new, empty folder" : `${matched.length} page${matched.length === 1 ? "" : "s"}`}
          </strong>
          <span className="db-preview-desc">{newFolder ? `“${newFolder}” is made when you create the database.` : describeSource(source)}</span>
          {!newFolder && matched.length > 0 && (
            <span className="db-preview-names">
              {matched.slice(0, 6).map((n) => (
                <span key={n.path}>{n.path.split("/").pop()!.replace(/\.md$/i, "")}</span>
              ))}
              {matched.length > 6 && <span className="more">+{matched.length - 6}</span>}
            </span>
          )}
        </div>
      </section>

      <section className="db-step">
        <h3>Columns</h3>
        <p className="db-hint">From the properties these pages use. You can change them any time.</p>
        <div className="db-columns">
          {columns.length === 0 && <span className="db-hint">No properties yet: the database starts with names, and columns appear as you add properties.</span>}
          {columns.map((c, i) => (
            <span key={c.id} className="db-chip-wrap">
            {c.type === "file" && columns[i - 1]?.type !== "file" && <span className="db-chip-label">From the file</span>}
            <button
              className="db-chip"
              aria-pressed={chosen.has(c.id)}
              onClick={() => {
                const next = new Set(chosen);
                if (next.has(c.id)) next.delete(c.id);
                else next.add(c.id);
                setPicked(next);
              }}
              title={c.type === "file" ? "From the file" : `${c.count} of ${matched.length} pages`}
            >
              {c.label}
              {c.type !== "file" && <span className="n">{c.count}</span>}
            </button>
            </span>
          ))}
        </div>
      </section>

      <section className="db-step">
        <h3>Look</h3>
        <div className="db-layouts" role="radiogroup" aria-label="Layout">
          {LAYOUTS.map((l) => (
            <button key={l.id} role="radio" aria-checked={layout === l.id} onClick={() => setLayout(l.id)}>
              <l.icon size={22} weight={layout === l.id ? "duotone" : "regular"} />
              {l.label}
            </button>
          ))}
        </div>
      </section>

      <footer className="db-foot">
        <span className="db-hint">Saved as an Obsidian database (.base), so it works in Obsidian too.</span>
        <button className="db-cancel" onClick={close}>
          Cancel
        </button>
        <button className="db-create" disabled={busy || (source.kind === "tag" && !source.tag) || (source.kind === "property" && !source.key)} onClick={() => void create()}>
          Create database
        </button>
      </footer>
    </Dialog>
  );
}
