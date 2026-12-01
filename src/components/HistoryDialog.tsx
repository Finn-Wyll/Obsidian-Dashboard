import { ArrowCounterClockwise, ClockCounterClockwise } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { changedLines, listVersions, restoreVersion, type Version } from "../lib/vault/history";
import { formatDate } from "../lib/vault/periodic";
import { useVault } from "../lib/vault/store";
import { countWords } from "./PageStats";
import { Dialog } from "./ui/Dialog";

export const useHistoryOpen = create<{ path: string | null }>(() => ({ path: null }));
export const openHistory = (path: string) => useHistoryOpen.setState({ path });
const close = () => useHistoryOpen.setState({ path: null });

function when(t: number) {
  const d = new Date(t);
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.round(s / 60)} minutes ago`;
  const today = formatDate(new Date(), "YYYY-MM-DD");
  if (formatDate(d, "YYYY-MM-DD") === today) return `Today, ${formatDate(d, "HH:mm")}`;
  return formatDate(d, "ddd D MMM, HH:mm");
}

/** Versions list plus a preview of the chosen one, with the lines that differ from now highlighted. */
export function HistoryPanel({ path, onDone, mobile = false }: { path: string; onDone: () => void; mobile?: boolean }) {
  const current = useVault((s) => s.notes[path]?.content ?? "");
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [sel, setSel] = useState(0);
  const [previewing, setPreviewing] = useState(!mobile);

  useEffect(() => {
    void listVersions(path).then(setVersions);
  }, [path]);

  const v = versions?.[sel];
  const changed = useMemo(() => (v ? changedLines(v.content, current) : new Set<number>()), [v, current]);
  const delta = v ? countWords(current) - countWords(v.content) : 0;

  if (versions === null) return <div className="history-empty">Loading…</div>;
  if (!versions.length)
    return (
      <div className="history-empty">
        <ClockCounterClockwise size={28} />
        <p>No earlier versions yet.</p>
        <p className="s">Inkwell keeps a version of this page from before your edits, at most every 10 minutes, on this device.</p>
      </div>
    );

  const restore = async () => {
    if (!v) return;
    await restoreVersion(path, v.content);
    useVault.getState().toast({ message: `Restored the version from ${when(v.time).toLowerCase()}` });
    onDone();
  };

  return (
    <div className="history" data-mobile={mobile} data-previewing={previewing}>
      <div className="history-list" role="listbox" aria-label="Versions">
        {versions.map((x, i) => (
          <button
            key={x.id ?? x.time}
            role="option"
            aria-selected={i === sel}
            className="history-row"
            onClick={() => (setSel(i), setPreviewing(true))}
          >
            <span className="t">{when(x.time)}</span>
            <span className="s">{countWords(x.content).toLocaleString()} words</span>
          </button>
        ))}
      </div>
      {v && previewing && (
        <div className="history-preview">
          <div className="history-bar">
            {mobile && (
              <button className="text-btn" onClick={() => setPreviewing(false)}>
                All versions
              </button>
            )}
            <span className="history-meta">
              {when(v.time)}
              {changed.size > 0 && ` · ${changed.size} line${changed.size === 1 ? "" : "s"} differ`}
              {delta !== 0 && ` · ${delta > 0 ? `${delta} words added since` : `${-delta} words removed since`}`}
            </span>
            <button className="primary-btn history-restore" onClick={() => void restore()}>
              <ArrowCounterClockwise size={15} /> Restore
            </button>
          </div>
          <pre className="history-text">
            {v.content.split("\n").map((line, i) => (
              <span key={i} className="history-line" data-changed={changed.has(i)}>
                {line || " "}
                {"\n"}
              </span>
            ))}
          </pre>
        </div>
      )}
    </div>
  );
}

/** Desktop page history window. */
export function HistoryDialog() {
  const path = useHistoryOpen((h) => h.path);
  if (!path) return null;
  return (
    <Dialog onClose={close} label="Page history" className="history-dialog">
      <header>
        <h2>History of “{path.split("/").pop()!.replace(/\.md$/i, "")}”</h2>
      </header>
      <HistoryPanel path={path} onDone={close} />
    </Dialog>
  );
}
