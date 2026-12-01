// A database (Obsidian Bases) as a Notion-style page: views as tabs, then a
// toolbar with where the pages come from, filters, sort, columns and a quick
// search. Every control edits the .base file in place, so Obsidian shows the
// same database; anything it can't show as a control is kept and labelled.
import {
  ArrowDown,
  ArrowUp,
  ArrowsDownUp,
  CaretDown,
  Cards,
  Check,
  Columns,
  Eye,
  EyeSlash,
  FileText,
  FolderSimple,
  Funnel,
  MagnifyingGlass,
  Plus,
  Rows,
  Sliders,
  Table as TableIcon,
  Tag as TagIcon,
  Trash,
  X,
  Database,
} from "@phosphor-icons/react";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { columnLabel, columnValue, editableKey, formatValue, parseBase, runView, type FileRecord } from "../lib/bases/base";
import {
  addView,
  columnsFor,
  describeSource,
  OPS,
  recordOf,
  removeView,
  renameView,
  rulesOf,
  setColumnName,
  setSource,
  setViewOrder,
  setViewRules,
  setViewSort,
  sourceOf,
  type ColumnInfo,
  type Layout,
  type Rule,
  type Source,
} from "../lib/bases/builder";
import { newRow, saveBase } from "../lib/bases/actions";
import { parseNote, stringifyProperties, splitFrontmatter, type PropertyValue } from "../lib/markdown/note";
import { propertyIndex, type PropType } from "../lib/vault/query";
import { isTemplatePath } from "../lib/vault/templateFolder";
import { useVault } from "../lib/vault/store";
import { play } from "../lib/skins/registry";
import { Popover } from "./ui/Popover";

function useRecords(): FileRecord[] {
  const notes = useVault((s) => s.notes);
  const files = useVault((s) => s.files);
  return useMemo(() => {
    const size = new Map(files.map((f) => [f.path, f.size]));
    return Object.values(notes)
      .filter((n) => /\.md$/i.test(n.path) && !isTemplatePath(n.path))
      .map((n) => recordOf(n, size.get(n.path)));
  }, [notes, files]);
}

async function setProperty(path: string, key: string, value: PropertyValue) {
  const s = useVault.getState();
  const note = s.notes[path];
  if (!note) return;
  const { raw, body } = splitFrontmatter(note.content);
  const props = { ...parseNote(note.content).properties, [key]: value };
  if (value === null || value === "" || (Array.isArray(value) && !value.length)) delete props[key];
  const nextRaw = stringifyProperties(raw, props);
  await s.saveNote(path, (nextRaw.trim() ? `---\n${nextRaw.replace(/\n$/, "")}\n---\n` : "") + body);
}

const pageName = (p: string) => p.split("/").pop()!.replace(/\.md$/i, "");
const open = (path: string) => useVault.getState().navigate({ kind: "note", path });

// ------------------------------------------------------------------ cells

function Cell({ path, column, value, type }: { path: string; column: string; value: unknown; type: PropType | "file" }) {
  const key = editableKey(column);
  const [draft, setDraft] = useState<string | null>(null);
  if (column === "file.name" || column === "file.basename") {
    return (
      <button className="base-name" onClick={() => open(path)}>
        <FileText size={15} /> <span>{pageName(path)}</span>
      </button>
    );
  }
  if (!key) return <span className="base-ro">{formatValue(value as never)}</span>;
  if (type === "checkbox" || typeof value === "boolean")
    return <input className="base-check" type="checkbox" checked={!!value} onChange={(e) => void setProperty(path, key, e.target.checked)} aria-label={key} />;
  if (type === "list" || Array.isArray(value)) {
    const items = Array.isArray(value) ? value.map(String) : value ? [String(value)] : [];
    return draft !== null ? (
      <input
        autoFocus
        className="base-input"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          void setProperty(path, key, draft.split(",").map((x) => x.trim()).filter(Boolean));
          setDraft(null);
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        aria-label={key}
      />
    ) : (
      <button className="base-chips" onClick={() => setDraft(items.join(", "))} aria-label={`Edit ${key}`}>
        {items.map((x) => (
          <span key={x} className="chip">
            {x}
          </span>
        ))}
        {!items.length && <span className="base-empty">Empty</span>}
      </button>
    );
  }
  const shown = draft ?? (type === "date" ? String(value ?? "").slice(0, 10) : formatValue(value as never));
  return (
    <input
      className="base-input"
      type={type === "date" ? "date" : type === "number" ? "number" : "text"}
      value={shown}
      placeholder="Empty"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft === null) return;
        const v: PropertyValue = type === "number" && draft.trim() !== "" && !Number.isNaN(Number(draft)) ? Number(draft) : draft;
        void setProperty(path, key, v);
        setDraft(null);
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      aria-label={key}
    />
  );
}

// ------------------------------------------------------------------ popovers

function Pop({ anchor, onClose, children, width = 320 }: { anchor: HTMLElement; onClose: () => void; children: ReactNode; width?: number }) {
  return (
    <Popover anchor={anchor} onClose={onClose}>
      <div className="menu base-pop" style={{ width }}>
        {children}
      </div>
    </Popover>
  );
}

function SourceEditor({ source, onChange }: { source: Source; onChange: (s: Source) => void }) {
  const files = useVault((s) => s.files);
  const notes = useVault((s) => s.notes);
  const folders = useMemo(() => files.filter((f) => f.kind === "folder" && !f.path.split("/").some((p) => p.startsWith(".")) && !isTemplatePath(f.path)).map((f) => f.path).sort(), [files]);
  const pages = useMemo(() => Object.values(notes).filter((n) => /\.md$/i.test(n.path) && !isTemplatePath(n.path)), [notes]);
  const tags = useMemo(() => [...new Set(pages.flatMap((n) => n.tags))].sort(), [pages]);
  const props = useMemo(() => propertyIndex(pages).filter((p) => !/^(tags|aliases|cssclasses)$/i.test(p.key)), [pages]);
  const kinds = [
    { id: "folder", label: "Folder", icon: FolderSimple },
    { id: "tag", label: "Tag", icon: TagIcon },
    { id: "property", label: "Property", icon: Sliders },
    { id: "all", label: "All", icon: Database },
  ] as const;
  const pick = (kind: Source["kind"]) =>
    onChange(
      kind === "folder" ? { kind, folder: folders[0] ?? "", subfolders: true }
      : kind === "tag" ? { kind, tag: tags[0] ?? "" }
      : kind === "property" ? { kind, key: props[0]?.key ?? "", value: props[0]?.values[0]?.value ?? "" }
      : { kind: "all" },
    );
  const info = source.kind === "property" ? props.find((p) => p.key === source.key) : undefined;
  return (
    <div className="base-source">
      <div className="db-segment small" role="radiogroup" aria-label="Pages from">
        {kinds.map((k) => (
          <button key={k.id} role="radio" aria-checked={source.kind === k.id} onClick={() => pick(k.id)}>
            <k.icon size={14} /> {k.label}
          </button>
        ))}
      </div>
      {source.kind === "folder" && (
        <>
          <select value={source.folder} onChange={(e) => onChange({ ...source, folder: e.target.value })} aria-label="Folder">
            {folders.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          <label className="db-check">
            <input type="checkbox" checked={source.subfolders} onChange={(e) => onChange({ ...source, subfolders: e.target.checked })} /> Include subfolders
          </label>
        </>
      )}
      {source.kind === "tag" && (
        <select value={source.tag} onChange={(e) => onChange({ kind: "tag", tag: e.target.value })} aria-label="Tag">
          {tags.map((t) => (
            <option key={t} value={t}>
              #{t}
            </option>
          ))}
        </select>
      )}
      {source.kind === "property" && (
        <div className="base-rule-row">
          <select value={source.key} onChange={(e) => onChange({ kind: "property", key: e.target.value, value: "" })} aria-label="Property">
            {props.map((p) => (
              <option key={p.key}>{p.key}</option>
            ))}
          </select>
          <span className="db-op">is</span>
          <select value={source.value} onChange={(e) => onChange({ ...source, value: e.target.value })} aria-label="Value">
            <option value="">anything</option>
            {info?.values.map((v) => (
              <option key={v.value}>{v.value}</option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

function RulesEditor({ rules, columns, onChange }: { rules: Rule[]; columns: ColumnInfo[]; onChange: (r: Rule[]) => void }) {
  const props = columns.filter((c) => c.type !== "file");
  const set = (i: number, r: Rule) => onChange(rules.map((x, j) => (j === i ? r : x)));
  return (
    <div className="base-rules">
      {rules.length === 0 && <p className="base-pop-hint">Show only pages that match. For example: status is active.</p>}
      {rules.map((r, i) =>
        "raw" in r ? (
          <div key={i} className="base-rule-row raw" title="Written in Obsidian; kept as it is">
            <code>{r.raw}</code>
            <button className="icon-btn" onClick={() => onChange(rules.filter((_, j) => j !== i))} aria-label="Remove filter">
              <X size={14} />
            </button>
          </div>
        ) : (
          <div key={i} className="base-rule-row">
            <select value={r.property} onChange={(e) => set(i, { ...r, property: e.target.value })} aria-label="Property">
              {[...new Set([r.property, ...props.map((p) => p.id)])].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <select value={r.op} onChange={(e) => set(i, { ...r, op: e.target.value as Rule extends { op: infer O } ? O : never })} aria-label="Condition">
              {OPS.map((o) => (
                <option key={o.op} value={o.op}>
                  {o.label}
                </option>
              ))}
            </select>
            {OPS.find((o) => o.op === r.op)?.needsValue && (
              <>
                <input list={`vals-${i}`} value={r.value} onChange={(e) => set(i, { ...r, value: e.target.value })} placeholder="Value" aria-label="Value" />
                <datalist id={`vals-${i}`}>
                  {props.find((p) => p.id === r.property)?.values.map((v) => (
                    <option key={v.value} value={v.value} />
                  ))}
                </datalist>
              </>
            )}
            <button className="icon-btn" onClick={() => onChange(rules.filter((_, j) => j !== i))} aria-label="Remove filter">
              <X size={14} />
            </button>
          </div>
        ),
      )}
      <button className="base-pop-add" onClick={() => onChange([...rules, { property: props[0]?.id ?? "status", op: "is", value: props[0]?.values[0]?.value ?? "" }])}>
        <Plus size={14} /> Add a filter
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ the database

/** Obsidian Bases rendered as a Notion-style database. */
export function BaseView({ path, embedded }: { path: string; embedded?: boolean }) {
  const content = useVault((s) => s.notes[path]?.content ?? "");
  const base = useMemo(() => parseBase(content), [content]);
  const records = useRecords();
  const [viewIndex, setViewIndex] = useState(0);
  const vi = Math.min(viewIndex, base.views.length - 1);
  const view = base.views[vi];
  const { rows: all, unsupported } = useMemo(() => runView(base, view, records), [base, view, records]);
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((r) => pageName(r.path).toLowerCase().includes(q) || Object.values(r.properties).some((v) => String(v ?? "").toLowerCase().includes(q)));
  }, [all, query]);
  const source = useMemo(() => sourceOf(base.filters), [base]);
  const rules = useMemo(() => rulesOf(view.filters), [view]);
  const notes = useVault((s) => s.notes);
  const columns = useMemo(() => columnsFor(all.map((r) => notes[r.path]).filter(Boolean)), [all, notes]);
  const typeOf = (c: string): PropType | "file" => (c.startsWith("file.") ? "file" : (columns.find((x) => x.id === c.replace(/^note\./, ""))?.type ?? "text"));

  const [pop, setPop] = useState<{ kind: "source" | "filter" | "sort" | "columns" | "view" | "addView" | "column"; anchor: HTMLElement; column?: string } | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const items = bodyRef.current?.querySelectorAll<HTMLElement>("tbody tr, .base-card, .base-list-row");
    if (items?.length) void play("listIn", [...items].slice(0, 30));
  }, [vi]);

  const save = (next: string) => void saveBase(path, next);
  const addRow = async () => {
    const created = await newRow(path);
    open(created);
  };

  const icon = (t: string) => (t === "cards" ? <Cards size={15} /> : t === "list" ? <Rows size={15} /> : <TableIcon size={15} />);
  const name = path.split("/").pop()!.replace(/\.base$/i, "");
  const shown = view.order;
  const sorts = view.sort ?? [];
  const bar = (kind: NonNullable<typeof pop>["kind"]) => (e: React.MouseEvent<HTMLElement>) => setPop({ kind, anchor: e.currentTarget });

  return (
    <div className="base" data-embedded={embedded ? "true" : "false"}>
      <div className="base-tabs" role="tablist">
        {embedded && (
          <button className="base-title" onClick={() => open(path)}>
            <Database size={16} weight="duotone" /> {name}
          </button>
        )}
        {base.views.map((v, i) => (
          <button
            key={v.name + i}
            role="tab"
            className="base-tab"
            aria-selected={i === vi}
            onClick={(e) => (i === vi ? setPop({ kind: "view", anchor: e.currentTarget }) : setViewIndex(i))}
            title={i === vi ? "View options" : v.name}
          >
            {icon(v.type)} {v.name}
            {i === vi && <CaretDown size={11} weight="bold" className="base-tab-caret" />}
          </button>
        ))}
        <button className="base-tab add" onClick={bar("addView")} aria-label="Add a view">
          <Plus size={14} />
        </button>
      </div>

      <div className="base-toolbar">
        <button className="base-tool source" onClick={bar("source")} title="Where the pages come from">
          {source.kind === "folder" ? <FolderSimple size={15} /> : source.kind === "tag" ? <TagIcon size={15} /> : source.kind === "property" ? <Sliders size={15} /> : <Database size={15} />}
          <span>{describeSource(source)}</span>
        </button>
        <span className="base-count">
          {rows.length}
          {rows.length !== all.length && ` of ${all.length}`} page{all.length === 1 ? "" : "s"}
        </span>
        <span className="base-spacer" />
        <label className="base-search">
          <MagnifyingGlass size={14} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search this database" />
        </label>
        <button className="base-tool" data-on={rules.length > 0} onClick={bar("filter")}>
          <Funnel size={15} /> Filter{rules.length > 0 && <span className="base-badge">{rules.length}</span>}
        </button>
        <button className="base-tool" data-on={sorts.length > 0} onClick={bar("sort")}>
          <ArrowsDownUp size={15} /> Sort{sorts.length > 0 && <span className="base-badge">{sorts.length}</span>}
        </button>
        <button className="base-tool" onClick={bar("columns")}>
          <Columns size={15} /> {view.type === "table" ? "Columns" : "Fields"}
        </button>
        <button className="base-tool primary" onClick={() => void addRow()}>
          <Plus size={15} weight="bold" /> New
        </button>
      </div>

      <div ref={bodyRef}>
        {view.type === "cards" ? (
          <div className="base-cards">
            {rows.map((r) => (
              <button key={r.path} className="base-card" onClick={() => open(r.path)}>
                <span className="t">{pageName(r.path)}</span>
                {shown
                  .filter((c) => c !== "file.name" && c !== "file.basename")
                  .map((c) => {
                    const v = formatValue(columnValue(c, r) as never);
                    return v ? (
                      <span key={c} className="s">
                        <span className="k">{columnLabel(c, base)}</span> {v}
                      </span>
                    ) : null;
                  })}
              </button>
            ))}
            <button className="base-card base-add" onClick={() => void addRow()}>
              <Plus size={16} /> New page
            </button>
          </div>
        ) : view.type === "list" ? (
          <div className="base-list">
            {rows.map((r) => (
              <button key={r.path} className="base-list-row" onClick={() => open(r.path)}>
                <FileText size={15} />
                <span className="t">{pageName(r.path)}</span>
                <span className="v">
                  {shown
                    .filter((c) => c !== "file.name" && c !== "file.basename")
                    .map((c) => formatValue(columnValue(c, r) as never))
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="base-table-wrap">
            <table className="base-table">
              <thead>
                <tr>
                  {shown.map((c) => {
                    const s = sorts.find((x) => x.property === c);
                    return (
                      <th key={c}>
                        <button className="base-th" onClick={(e) => setPop({ kind: "column", anchor: e.currentTarget, column: c })}>
                          {columnLabel(c, base)}
                          {s && (s.direction === "DESC" ? <ArrowDown size={12} weight="bold" /> : <ArrowUp size={12} weight="bold" />)}
                        </button>
                      </th>
                    );
                  })}
                  <th className="base-th-add">
                    <button className="base-th" onClick={bar("columns")} aria-label="Add a column">
                      <Plus size={14} />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.path}>
                    {shown.map((c) => (
                      <td key={c}>
                        <Cell path={r.path} column={c} value={columnValue(c, r)} type={typeOf(c)} />
                      </td>
                    ))}
                    <td />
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

      {rows.length === 0 && (
        <div className="base-empty-state">
          {all.length && query ? (
            <>No pages match “{query}”.</>
          ) : rules.length ? (
            <>No pages match the filters. <button onClick={bar("filter")}>Change filters</button></>
          ) : (
            <>Nothing here yet. <button onClick={() => void addRow()}>Add the first page</button> or <button onClick={bar("source")}>show pages from somewhere else</button>.</>
          )}
        </div>
      )}
      {unsupported.length > 0 && (
        <div className="base-warn">
          Some filters use features Inkwell can’t evaluate yet ({unsupported.slice(0, 2).join(", ")}), so extra pages may show. Obsidian shows the exact result.
        </div>
      )}

      {pop?.kind === "source" && (
        <Pop anchor={pop.anchor} onClose={() => setPop(null)} width={360}>
          <div className="base-pop-title">Show pages from</div>
          <SourceEditor source={source} onChange={(s) => save(setSource(content, s))} />
        </Pop>
      )}
      {pop?.kind === "filter" && (
        <Pop anchor={pop.anchor} onClose={() => setPop(null)} width={460}>
          <div className="base-pop-title">Filters for “{view.name}”</div>
          <RulesEditor rules={rules} columns={columns} onChange={(r) => save(setViewRules(content, vi, r))} />
        </Pop>
      )}
      {pop?.kind === "sort" && (
        <Pop anchor={pop.anchor} onClose={() => setPop(null)} width={360}>
          <div className="base-pop-title">Sort</div>
          {sorts.length === 0 && <p className="base-pop-hint">Pages are in name order.</p>}
          {sorts.map((s, i) => (
            <div key={i} className="base-rule-row">
              <select
                value={s.property}
                onChange={(e) => save(setViewSort(content, vi, sorts.map((x, j) => (j === i ? { ...x, property: e.target.value } : x))))}
                aria-label="Sort by"
              >
                {[...new Set([s.property, "file.name", ...columns.map((c) => c.id)])].map((c) => (
                  <option key={c} value={c}>
                    {columnLabel(c, base)}
                  </option>
                ))}
              </select>
              <select
                value={String(s.direction).toUpperCase()}
                onChange={(e) => save(setViewSort(content, vi, sorts.map((x, j) => (j === i ? { ...x, direction: e.target.value as "ASC" } : x))))}
                aria-label="Direction"
              >
                <option value="ASC">A → Z, low → high</option>
                <option value="DESC">Z → A, high → low</option>
              </select>
              <button className="icon-btn" onClick={() => save(setViewSort(content, vi, sorts.filter((_, j) => j !== i)))} aria-label="Remove sort">
                <X size={14} />
              </button>
            </div>
          ))}
          <button className="base-pop-add" onClick={() => save(setViewSort(content, vi, [...sorts, { property: columns[0]?.id ?? "file.mtime", direction: "ASC" }]))}>
            <Plus size={14} /> Add a sort
          </button>
        </Pop>
      )}
      {pop?.kind === "columns" && (
        <Pop anchor={pop.anchor} onClose={() => setPop(null)} width={300}>
          <div className="base-pop-title">{view.type === "table" ? "Columns" : "Fields"}</div>
          {[...new Set([...shown, ...columns.map((c) => c.id)])]
            .filter((c) => c !== "file.basename")
            .map((c) => {
              const on = shown.includes(c);
              const i = shown.indexOf(c);
              const fixed = c === "file.name";
              return (
                <div key={c} className="base-col-row" data-on={on}>
                  <button
                    className="base-col-toggle"
                    disabled={fixed}
                    onClick={() => save(setViewOrder(content, vi, on ? shown.filter((x) => x !== c) : [...shown, c]))}
                    aria-pressed={on}
                  >
                    {on ? <Eye size={15} /> : <EyeSlash size={15} />} {columnLabel(c, base)}
                  </button>
                  {on && !fixed && (
                    <span className="base-col-move">
                      <button className="icon-btn" disabled={i <= 1} onClick={() => save(setViewOrder(content, vi, swap(shown, i, i - 1)))} aria-label="Move left">
                        <ArrowUp size={13} />
                      </button>
                      <button className="icon-btn" disabled={i >= shown.length - 1} onClick={() => save(setViewOrder(content, vi, swap(shown, i, i + 1)))} aria-label="Move right">
                        <ArrowDown size={13} />
                      </button>
                    </span>
                  )}
                </div>
              );
            })}
          <p className="base-pop-hint">New columns come from page properties. Add a property to any page and it appears here.</p>
        </Pop>
      )}
      {pop?.kind === "column" && pop.column && (
        <Pop anchor={pop.anchor} onClose={() => setPop(null)} width={240}>
          <ColumnMenu
            label={columnLabel(pop.column, base)}
            onSort={(d) => (save(setViewSort(content, vi, [{ property: pop.column!, direction: d }])), setPop(null))}
            onHide={pop.column === "file.name" ? undefined : () => (save(setViewOrder(content, vi, shown.filter((x) => x !== pop.column))), setPop(null))}
            onRename={(n) => save(setColumnName(content, pop.column!, n))}
          />
        </Pop>
      )}
      {pop?.kind === "view" && (
        <Pop anchor={pop.anchor} onClose={() => setPop(null)} width={260}>
          <ViewMenu
            name={view.name}
            canDelete={base.views.length > 1}
            onRename={(n) => save(renameView(content, vi, n))}
            onDelete={() => {
              save(removeView(content, vi));
              setViewIndex(0);
              setPop(null);
            }}
          />
        </Pop>
      )}
      {pop?.kind === "addView" && (
        <Pop anchor={pop.anchor} onClose={() => setPop(null)} width={220}>
          <div className="base-pop-title">Add a view</div>
          {(["table", "cards", "list"] as Layout[]).map((t) => (
            <button
              key={t}
              className="menu-item"
              onClick={() => {
                const label = t.charAt(0).toUpperCase() + t.slice(1);
                save(addView(content, t, label, shown));
                setViewIndex(base.views.length);
                setPop(null);
              }}
            >
              <span className="icon">{icon(t)}</span>
              <span className="title">{t === "table" ? "Table" : t === "cards" ? "Cards" : "List"}</span>
            </button>
          ))}
        </Pop>
      )}
    </div>
  );
}

const swap = <T,>(a: T[], i: number, j: number) => {
  const b = [...a];
  [b[i], b[j]] = [b[j], b[i]];
  return b;
};

function ColumnMenu({ label, onSort, onHide, onRename }: { label: string; onSort: (d: "ASC" | "DESC") => void; onHide?: () => void; onRename: (n: string) => void }) {
  const [name, setName] = useState(label);
  return (
    <>
      <input
        className="base-pop-input"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name !== label && onRename(name)}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        aria-label="Column name"
      />
      <button className="menu-item" onClick={() => onSort("ASC")}>
        <span className="icon">
          <ArrowUp size={15} />
        </span>
        <span className="title">Sort ascending</span>
      </button>
      <button className="menu-item" onClick={() => onSort("DESC")}>
        <span className="icon">
          <ArrowDown size={15} />
        </span>
        <span className="title">Sort descending</span>
      </button>
      {onHide && (
        <button className="menu-item" onClick={onHide}>
          <span className="icon">
            <EyeSlash size={15} />
          </span>
          <span className="title">Hide column</span>
        </button>
      )}
    </>
  );
}

function ViewMenu({ name, canDelete, onRename, onDelete }: { name: string; canDelete: boolean; onRename: (n: string) => void; onDelete: () => void }) {
  const [draft, setDraft] = useState(name);
  return (
    <>
      <input
        className="base-pop-input"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft.trim() && draft !== name && onRename(draft.trim())}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        aria-label="View name"
      />
      {canDelete && (
        <button className="menu-item danger" onClick={onDelete}>
          <span className="icon">
            <Trash size={15} />
          </span>
          <span className="title">Delete view</span>
        </button>
      )}
      <div className="base-pop-hint">
        <Check size={12} /> Changes save to the .base file.
      </div>
    </>
  );
}

