import { Cards, FileText, Plus, Table as TableIcon, Rows } from "@phosphor-icons/react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  columnLabel,
  columnValue,
  editableKey,
  formatValue,
  parseBase,
  runView,
  targetFolder,
  type FileRecord,
} from "../lib/bases/base";
import { parseNote, stringifyProperties, splitFrontmatter, type PropertyValue } from "../lib/markdown/note";
import { useVault } from "../lib/vault/store";
import { play } from "../lib/skins/registry";

function useRecords(): FileRecord[] {
  const notes = useVault((s) => s.notes);
  const files = useVault((s) => s.files);
  return useMemo(() => {
    const size = new Map(files.map((f) => [f.path, f.size]));
    return Object.values(notes)
      .filter((n) => /\.md$/i.test(n.path))
      .map((n) => ({
        path: n.path,
        mtime: n.mtime,
        size: size.get(n.path) ?? n.content.length,
        properties: parseNote(n.content).properties,
        tags: n.tags,
        links: n.links.map((l) => l.resolved ?? l.target),
      }));
  }, [notes, files]);
}

async function setProperty(path: string, key: string, value: PropertyValue) {
  const s = useVault.getState();
  const note = s.notes[path];
  if (!note) return;
  const { raw, body } = splitFrontmatter(note.content);
  const props = { ...parseNote(note.content).properties, [key]: value };
  if (value === null || value === "") delete props[key];
  const nextRaw = stringifyProperties(raw, props);
  await s.saveNote(path, (nextRaw.trim() ? `---\n${nextRaw}\n---\n` : "") + body);
}

function Cell({ path, column, value }: { path: string; column: string; value: unknown }) {
  const key = editableKey(column);
  const [draft, setDraft] = useState<string | null>(null);
  if (column === "file.name" || column === "file.basename") {
    return (
      <button className="base-name" onClick={() => useVault.getState().navigate({ kind: "note", path })}>
        <FileText size={15} /> {path.split("/").pop()!.replace(/\.md$/i, "")}
      </button>
    );
  }
  if (!key) return <span>{formatValue(value as never)}</span>;
  if (typeof value === "boolean")
    return <input type="checkbox" checked={value} onChange={(e) => void setProperty(path, key, e.target.checked)} />;
  const shown = draft ?? formatValue(value as never);
  return (
    <input
      value={shown}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft === null) return;
        const v: PropertyValue = Array.isArray(value)
          ? draft.split(",").map((x) => x.trim()).filter(Boolean)
          : typeof value === "number" && draft.trim() !== "" && !Number.isNaN(Number(draft))
            ? Number(draft)
            : draft;
        void setProperty(path, key, v);
        setDraft(null);
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

/** Obsidian Bases rendered as a Notion-style database (table or cards). */
export function BaseView({ path, embedded }: { path: string; embedded?: boolean }) {
  const content = useVault((s) => s.notes[path]?.content ?? "");
  const base = useMemo(() => parseBase(content), [content]);
  const records = useRecords();
  const [viewIndex, setViewIndex] = useState(0);
  const view = base.views[Math.min(viewIndex, base.views.length - 1)];
  const { rows, unsupported } = useMemo(() => runView(base, view, records), [base, view, records]);
  const bodyRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const items = bodyRef.current?.querySelectorAll<HTMLElement>("tbody tr, .base-card");
    if (items?.length) void play("listIn", [...items].slice(0, 30));
  }, [viewIndex]);

  const addRow = async () => {
    const s = useVault.getState();
    const folder = targetFolder(base);
    const created = await s.createNote(folder, "Untitled");
    s.navigate({ kind: "note", path: created });
  };

  const icon = (t: string) => (t === "cards" ? <Cards size={15} /> : t === "list" ? <Rows size={15} /> : <TableIcon size={15} />);
  const name = path.split("/").pop()!.replace(/\.base$/i, "");

  return (
    <div className="base" data-embedded={embedded ? "true" : "false"}>
      <div className="base-tabs" role="tablist">
        {embedded && (
          <button className="base-title" onClick={() => useVault.getState().navigate({ kind: "note", path })}>
            {name}
          </button>
        )}
        {base.views.map((v, i) => (
          <button
            key={v.name + i}
            role="tab"
            className="base-tab"
            aria-selected={i === viewIndex}
            onClick={() => setViewIndex(i)}
          >
            {icon(v.type)} {v.name}
          </button>
        ))}
      </div>
      <div ref={bodyRef}>
        {view.type === "cards" ? (
          <div className="base-cards">
            {rows.map((r) => (
              <button key={r.path} className="base-card" onClick={() => useVault.getState().navigate({ kind: "note", path: r.path })}>
                <span className="t">{r.path.split("/").pop()!.replace(/\.md$/i, "")}</span>
                {view.order
                  .filter((c) => c !== "file.name" && c !== "file.basename")
                  .map((c) => {
                    const v = formatValue(columnValue(c, r) as never);
                    return v ? (
                      <span key={c} className="s">
                        {columnLabel(c, base)}: {v}
                      </span>
                    ) : null;
                  })}
              </button>
            ))}
            <button className="base-card base-add" onClick={() => void addRow()}>
              <Plus size={16} /> New page
            </button>
          </div>
        ) : (
          <div className="base-table-wrap">
            <table className="base-table">
              <thead>
                <tr>
                  {view.order.map((c) => (
                    <th key={c}>{columnLabel(c, base)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.path}>
                    {view.order.map((c) => (
                      <td key={c}>
                        <Cell path={r.path} column={c} value={columnValue(c, r)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <button className="base-new" onClick={() => void addRow()}>
              <Plus size={15} /> New page
            </button>
          </div>
        )}
      </div>
      {rows.length === 0 && <div className="muted" style={{ padding: "8px 0" }}>No pages match this view yet.</div>}
      {unsupported.length > 0 && (
        <div className="base-warn">
          Some filters use features Inkwell can’t evaluate yet ({unsupported.slice(0, 2).join(", ")}), so extra pages may show. Obsidian shows the exact result.
        </div>
      )}
    </div>
  );
}
