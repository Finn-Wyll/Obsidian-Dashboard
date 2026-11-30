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
} from "@phosphor-icons/react";
import { useState, type JSX } from "react";
import type { Properties as Props, PropertyValue } from "../lib/markdown/note";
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

  return (
    <div className="props">
      {entries.map(([k, v]) => (
        <div className="prop-row" key={k}>
          <button className="prop-key" onClick={(e) => setKeyMenu({ el: e.currentTarget, key: k })}>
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
          <div className="menu" style={{ width: 220 }}>
            <button
              className="menu-item"
              data-danger="true"
              onClick={() => {
                const next = { ...properties };
                delete next[keyMenu.key];
                onChange(next);
                setKeyMenu(null);
              }}
            >
              <span className="icon">
                <Trash size={17} />
              </span>
              <span className="title">Delete property</span>
            </button>
          </div>
        </Popover>
      )}
    </div>
  );
}
