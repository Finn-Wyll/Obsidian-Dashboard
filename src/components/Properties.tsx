import {
  CalendarBlank,
  CheckSquare,
  Hash,
  ListBullets,
  Plus,
  TextAlignLeft,
  Tag,
  X,
  Trash,
  ArrowUp,
  ArrowDown,
  DotsSixVertical,
} from "@phosphor-icons/react";
import { useRef, useState, type JSX } from "react";
import { moveProperty, renameProperty, type Properties as Props, type PropertyValue } from "../lib/markdown/note";
import { Popover } from "./ui/Popover";

type Kind = "text" | "number" | "checkbox" | "date" | "list" | "tags";

function kindOf(key: string, v: PropertyValue): Kind {
  if (key === "tags" || key === "aliases" || key === "cssclasses") return key === "tags" ? "tags" : "list";
  if (Array.isArray(v)) return "list";
  if (typeof v === "boolean") return "checkbox";
  if (typeof v === "number") return "number";
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return "date";
  return "text";
}

const ICON: Record<Kind, JSX.Element> = {
  text: <TextAlignLeft size={16} />,
  number: <Hash size={16} />,
  checkbox: <CheckSquare size={16} />,
  date: <CalendarBlank size={16} />,
  list: <ListBullets size={16} />,
  tags: <Tag size={16} />,
};

const NEW_TYPES: { kind: Kind; label: string; value: PropertyValue }[] = [
  { kind: "text", label: "Text", value: "" },
  { kind: "number", label: "Number", value: 0 },
  { kind: "checkbox", label: "Checkbox", value: false },
  { kind: "date", label: "Date", value: new Date().toISOString().slice(0, 10) },
  { kind: "list", label: "List", value: [] },
  { kind: "tags", label: "Tags", value: [] },
];

function ListValue({ value, tags, onChange }: { value: string[]; tags?: boolean; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const commit = () => {
    const parts = draft
      .split(",")
      .map((s) => s.trim().replace(tags ? /^#/ : /^$/, ""))
      .filter(Boolean);
    if (parts.length) onChange([...value, ...parts]);
    setDraft("");
  };
  return (
    <>
      {value.map((item, i) => (
        <span key={item + i} className={tags ? "chip tag" : "chip"}>
          {item}
          <button aria-label={`Remove ${item}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>
            <X size={11} weight="bold" />
          </button>
        </span>
      ))}
      <input
        className="chip-input"
        value={draft}
        placeholder={value.length ? "" : "Empty"}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            commit();
          } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
        }}
      />
    </>
  );
}

function Value({ k, v, onChange }: { k: string; v: PropertyValue; onChange: (v: PropertyValue) => void }) {
  const kind = kindOf(k, v);
  const [text, setText] = useState(v === null ? "" : String(v));
  if (kind === "checkbox") return <input type="checkbox" checked={Boolean(v)} onChange={(e) => onChange(e.target.checked)} />;
  if (kind === "list" || kind === "tags")
    return <ListValue value={Array.isArray(v) ? v : []} tags={kind === "tags"} onChange={onChange} />;
  if (kind === "date")
    return <input type="date" value={String(v ?? "")} onChange={(e) => onChange(e.target.value || null)} />;
  return (
    <input
      type={kind === "number" ? "number" : "text"}
      value={text}
      placeholder="Empty"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const next = kind === "number" ? (text === "" ? null : Number(text)) : text === "" ? null : text;
        if (next !== v) onChange(next);
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

/** Notion-style property rows over the note's YAML frontmatter. */
export function PropertiesPanel({ properties, onChange }: { properties: Props; onChange: (p: Props) => void }) {
  const [adding, setAdding] = useState<HTMLElement | null>(null);
  const [keyMenu, setKeyMenu] = useState<{ el: HTMLElement; key: string } | null>(null);
  const [newName, setNewName] = useState("");
  const entries = Object.entries(properties);
  const listRef = useRef<HTMLDivElement>(null);
  // Dragging a row by its handle: which row, how far, and where it would land.
  const [drag, setDrag] = useState<{ key: string; from: number; dy: number; to: number; height: number } | null>(null);
  const mids = useRef<number[]>([]);

  const startDrag = (e: React.PointerEvent<HTMLElement>, key: string, index: number) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const rows = [...(listRef.current?.querySelectorAll<HTMLElement>(":scope > .prop-row") ?? [])];
    const rects = rows.map((r) => r.getBoundingClientRect());
    mids.current = rects.map((r) => r.top + r.height / 2);
    const startY = e.clientY;
    const height = rects[index]?.height ?? 32;
    setDrag({ key, from: index, dy: 0, to: index, height });
    const move = (ev: PointerEvent) => {
      const dy = ev.clientY - startY;
      // It lands after every other row whose middle it has passed.
      const y = mids.current[index] + dy;
      const to = mids.current.filter((m, j) => j !== index && m < y).length;
      setDrag((d) => (d ? { ...d, dy, to } : d));
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      setDrag((d) => {
        if (d && d.to !== d.from) onChange(moveProperty(properties, d.key, d.to));
        return null;
      });
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };

  // Where each row sits while another is being dragged over it.
  const shiftOf = (i: number) => {
    if (!drag || i === drag.from) return 0;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -drag.height;
    if (drag.from > drag.to && i >= drag.to && i < drag.from) return drag.height;
    return 0;
  };

  return (
    <div className="props" ref={listRef} data-dragging={!!drag}>
      {entries.map(([k, v], i) => (
        <div
          className="prop-row"
          key={k}
          data-drag={drag?.key === k}
          style={drag ? { transform: `translateY(${drag.key === k ? drag.dy : shiftOf(i)}px)` } : undefined}
        >
          <span
            className="prop-grip"
            onPointerDown={(e) => startDrag(e, k, i)}
            role="button"
            tabIndex={-1}
            aria-label={`Drag to reorder ${k}`}
            title="Drag to reorder"
          >
            <DotsSixVertical size={14} weight="bold" />
          </span>
          <button className="prop-key" onClick={(e) => setKeyMenu({ el: e.currentTarget, key: k })} title="Rename, move or delete">
            {ICON[kindOf(k, v)]}
            <span>{k}</span>
          </button>
          <div className="prop-value">
            <Value k={k} v={v} onChange={(nv) => onChange({ ...properties, [k]: nv })} />
          </div>
        </div>
      ))}
      <button className="text-btn add-prop" onClick={(e) => setAdding(e.currentTarget)}>
        <Plus size={14} /> Add a property
      </button>

      {adding && (
        <Popover anchor={adding} onClose={() => setAdding(null)}>
          <div className="menu" style={{ width: 240 }}>
            <div className="field" style={{ margin: "4px 10px 6px" }}>
              <input autoFocus placeholder="Property name" value={newName} onChange={(e) => setNewName(e.target.value)} />
            </div>
            <div className="menu-group-label">Type</div>
            {NEW_TYPES.map((t) => (
              <button
                key={t.kind}
                className="menu-item"
                onClick={() => {
                  const name = (newName.trim() || (t.kind === "tags" ? "tags" : t.label.toLowerCase())).replace(/:/g, "");
                  if (!(name in properties)) onChange({ ...properties, [name]: t.value });
                  setNewName("");
                  setAdding(null);
                }}
              >
                <span className="icon">{ICON[t.kind]}</span>
                <span className="title">{t.label}</span>
              </button>
            ))}
          </div>
        </Popover>
      )}
      {keyMenu && (
        <Popover anchor={keyMenu.el} onClose={() => setKeyMenu(null)}>
          <KeyMenu
            name={keyMenu.key}
            index={entries.findIndex(([k]) => k === keyMenu.key)}
            count={entries.length}
            taken={(n) => n !== keyMenu.key && n in properties}
            onRename={(n) => {
              onChange(renameProperty(properties, keyMenu.key, n));
              setKeyMenu(null);
            }}
            onMove={(to) => {
              onChange(moveProperty(properties, keyMenu.key, to));
              setKeyMenu(null);
            }}
            onDelete={() => {
              const next = { ...properties };
              delete next[keyMenu.key];
              onChange(next);
              setKeyMenu(null);
            }}
          />
        </Popover>
      )}
    </div>
  );
}

/** Rename a property (Return to save), move it, or delete it. */
function KeyMenu({
  name,
  index,
  count,
  taken,
  onRename,
  onMove,
  onDelete,
}: {
  name: string;
  index: number;
  count: number;
  taken: (n: string) => boolean;
  onRename: (n: string) => void;
  onMove: (to: number) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState(name);
  const clean = draft.replace(/:/g, "").trim();
  const clash = clean !== name && taken(clean);
  const commit = () => clean && clean !== name && !clash && onRename(clean);
  return (
    <div className="menu" style={{ width: 240 }}>
      <div className="field" style={{ margin: "4px 10px 2px" }}>
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => e.key === "Enter" && commit()}
          onBlur={commit}
          aria-label="Property name"
          aria-invalid={clash}
        />
      </div>
      <div className="prop-menu-hint" data-error={clash}>
        {clash ? `This page already has “${clean}”.` : "Rename here. Other pages keep their own names."}
      </div>
      <button className="menu-item" disabled={index <= 0} onClick={() => onMove(index - 1)}>
        <span className="icon">
          <ArrowUp size={17} />
        </span>
        <span className="title">Move up</span>
      </button>
      <button className="menu-item" disabled={index >= count - 1} onClick={() => onMove(index + 1)}>
        <span className="icon">
          <ArrowDown size={17} />
        </span>
        <span className="title">Move down</span>
      </button>
      <button className="menu-item" data-danger="true" onClick={onDelete}>
        <span className="icon">
          <Trash size={17} />
        </span>
        <span className="title">Delete property</span>
      </button>
    </div>
  );
}
