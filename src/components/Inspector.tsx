import { ArrowsOutSimple, FileText, LinkBreak } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { splitFrontmatter } from "../lib/markdown/note";
import { modeFor, useVault } from "../lib/vault/store";
import { openFromEvent } from "../lib/vault/tabs";
import { GraphCanvas } from "./GraphCanvas";
import { headingsOf, Outline } from "./Outline";
import { openTag } from "./CommandPalette";
import { useGraphSettings } from "./GraphView";

const NONE: string[] = [];

function snippet(content: string, target: string): string {
  const name = target.split("/").pop()!.replace(/\.md$/i, "").toLowerCase();
  const body = splitFrontmatter(content).body;
  const line = body.split("\n").find((l) => l.toLowerCase().includes(`[[${name}`) || l.toLowerCase().includes(`/${name}`));
  return (line ?? body.slice(0, 140)).replace(/[#>*_`]|\[\[|\]\]/g, "").trim().slice(0, 160);
}

/** Right-hand panel: local graph, backlinks, outgoing links and tags for the open note. */
export function Inspector({ path }: { path: string }) {
  const notes = useVault((s) => s.notes);
  const backlinks = useVault((s) => s.backlinks[path] ?? NONE);
  const navigate = useVault((s) => s.navigate);
  const [settings] = useGraphSettings();
  const [depth, setDepth] = useState(1);
  const note = notes[path];
  const local = useMemo(() => ({ ...settings, search: "" }), [settings]);
  const outgoing = useMemo(() => {
    const seen = new Set<string>();
    return (note?.links ?? []).filter((l) => {
      const k = l.resolved ?? "?" + l.target;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [note]);

  return (
    <aside className="inspector" aria-label="Links">
      <h3>
        Local graph
        <span style={{ display: "flex", gap: 2, alignItems: "center" }}>
          <span className="segmented" role="group" aria-label="Depth">
            {[1, 2, 3].map((d) => (
              <button key={d} aria-pressed={depth === d} onClick={() => setDepth(d)} style={{ height: 20, padding: "0 7px" }}>
                {d}
              </button>
            ))}
          </span>
          <button className="icon-btn sm" title="Open graph view" onClick={() => navigate({ kind: "graph" })}>
            <ArrowsOutSimple size={13} />
          </button>
        </span>
      </h3>
      <div className="local-graph">
        <GraphCanvas settings={local} focus={{ path, depth }} compact />
      </div>

      {note && headingsOf(note.content).length > 0 && (
        <>
          <h3>Outline</h3>
          <Outline path={path} />
        </>
      )}

      <h3>Backlinks {backlinks.length > 0 && <span>{backlinks.length}</span>}</h3>
      {backlinks.length === 0 && <div className="muted">No other pages link here yet.</div>}
      {backlinks.map((b) => (
        <button key={b} className="link-row" onClick={(e) => openFromEvent({ kind: "note", path: b }, e)} onAuxClick={(e) => openFromEvent({ kind: "note", path: b }, e)}>
          <span className="t">
            <FileText size={14} /> {b.split("/").pop()!.replace(/\.md$/i, "")}
          </span>
          <span className="s">{snippet(notes[b]?.content ?? "", path)}</span>
        </button>
      ))}

      <h3>Links on this page {outgoing.length > 0 && <span>{outgoing.length}</span>}</h3>
      {outgoing.length === 0 && <div className="muted">Type [[ in the page to link another page.</div>}
      {outgoing.map((l) => (
        <button
          key={l.resolved ?? l.target}
          className="link-row"
          onClick={(e) => void useVault.getState().openLink(l.target, path, { mode: modeFor(e) })}
          title={l.resolved ? l.resolved : "Not created yet; click to create"}
        >
          <span className="t" style={l.resolved ? undefined : { color: "var(--unresolved)" }}>
            {l.resolved ? <FileText size={14} /> : <LinkBreak size={14} />}
            {(l.resolved ?? l.target).split("/").pop()!.replace(/\.md$/i, "")}
          </span>
        </button>
      ))}

      {note && note.tags.length > 0 && (
        <>
          <h3>Tags</h3>
          <div className="tag-list">
            {note.tags.map((t) => (
              <button key={t} className="chip tag" title={`Pages tagged #${t}`} onClick={() => openTag(t)}>
                #{t}
              </button>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}
