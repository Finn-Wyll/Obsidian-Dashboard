import { Export, FileDoc, FileText, Hash } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import { EXPORTS, exportNote, type ExportFormat } from "../lib/exchange/io";
import { Popover } from "./ui/Popover";

export const EXPORT_ICONS: Record<ExportFormat, typeof Hash> = { md: Hash, docx: FileDoc, txt: FileText };

/** Toolbar button: export the open page as Markdown, Word or plain text. */
export function ExportMenu({ path }: { path: string }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button ref={btn} className="icon-btn no-drag" title="Export" aria-label="Export" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Export size={17} />
      </button>
      {open && btn.current && (
        <Popover anchor={btn.current} onClose={() => setOpen(false)} placement="bottom-end">
          <div className="menu" style={{ width: 250 }}>
            <div className="menu-group-label">Export page as</div>
            {EXPORTS.map((f) => {
              const Icon = EXPORT_ICONS[f.id];
              return (
                <button key={f.id} className="menu-item" onClick={() => (setOpen(false), void exportNote(path, f.id))}>
                  <span className="icon"><Icon size={17} /></span>
                  <span className="title">{f.label}</span>
                  <span className="hint">{f.hint.split(",")[0]}</span>
                </button>
              );
            })}
          </div>
        </Popover>
      )}
    </>
  );
}
