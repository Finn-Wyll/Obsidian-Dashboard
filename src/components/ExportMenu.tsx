import { ClockCounterClockwise, DotsThreeCircle, FileDoc, FilePdf, FileText, Hash } from "@phosphor-icons/react";
import { openHistory } from "./HistoryDialog";
import { isTauri } from "../lib/backend";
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
      <button ref={btn} className="icon-btn no-drag" title="Page history, PDF and export" aria-label="More page actions" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <DotsThreeCircle size={18} />
      </button>
      {open && btn.current && (
        <Popover anchor={btn.current} onClose={() => setOpen(false)} placement="bottom-end">
          <div className="menu" style={{ width: 250 }}>
            <div className="menu-sep" />
            <div className="menu-group-label">Export page as</div>
            <button className="menu-item" onClick={() => (setOpen(false), openHistory(path))}>
              <span className="icon"><ClockCounterClockwise size={17} /></span>
              <span className="title">Page history…</span>
            </button>
            <div className="menu-sep" />
            <button className="menu-item" onClick={() => (setOpen(false), void printPage())}>
              <span className="icon"><FilePdf size={17} /></span>
              <span className="title">PDF or print…</span>
              <span className="hint">⌘P</span>
            </button>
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

/** Opens the print dialog for the open page (Save as PDF lives there on the Mac). */
export async function printPage() {
  if (isTauri) {
    const { invoke } = await import("@tauri-apps/api/core");
    try {
      await invoke("print_page");
      return;
    } catch {
      /* fall back to the web print below */
    }
  }
  window.print();
}
