import { isTemplatePath } from "../lib/vault/templateFolder";
import { Graph, NotePencil } from "@phosphor-icons/react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { splitFrontmatter } from "../lib/markdown/note";
import { openFromEvent } from "../lib/vault/tabs";
import { useVault } from "../lib/vault/store";
import { play } from "../lib/skins/registry";

function preview(content: string) {
  return splitFrontmatter(content)
    .body.replace(/^>\s*\[![^\]]+\][+-]?/gm, "")
    .replace(/!?\[\[([^\]|]+)(\|([^\]]+))?\]\]/g, (_, a, __, b) => b ?? a)
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, "")
    .replace(/\|/g, " ")
    .replace(/[#>*_`=~]|^\s*[-+]\s(\[.\]\s)?/gm, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

function ago(ms: number) {
  const d = (Date.now() - ms) / 1000;
  if (d < 60) return "Just now";
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function Home() {
  const vault = useVault((s) => s.vault)!;
  const notes = useVault((s) => s.notes);
  const grid = useRef<HTMLDivElement>(null);
  const recent = useMemo(
    () =>
      Object.values(notes)
        .filter((n) => /\.(md|base)$/i.test(n.path) && !isTemplatePath(n.path))
        .sort((a, b) => b.mtime - a.mtime)
        .slice(0, 12),
    [notes],
  );
  const counts = useMemo(() => {
    const md = Object.values(notes).filter((n) => /\.md$/i.test(n.path));
    return { pages: md.length, links: md.reduce((a, n) => a + n.links.filter((l) => l.resolved).length, 0) };
  }, [notes]);

  useLayoutEffect(() => {
    if (grid.current) void play("listIn", [...grid.current.children] as HTMLElement[]);
  }, []);

  const newPage = async () => {
    const s = useVault.getState();
    const p = await s.createNote("", "Untitled");
    s.navigate({ kind: "note", path: p });
  };

  return (
    <div className="home">
      <h1 data-scramble>{vault.name}</h1>
      <p className="lead">
        {counts.pages} pages and {counts.links} links. Everything here is plain Markdown in your Obsidian vault.
      </p>
      <div style={{ display: "flex", gap: 8 }}>
        <button className="primary-btn" onClick={() => void newPage()}>
          <NotePencil size={16} /> New page
        </button>
        <button className="secondary-btn" onClick={() => useVault.getState().navigate({ kind: "graph" })}>
          <Graph size={16} /> Open graph
        </button>
      </div>
      <h2>Recently edited</h2>
      {recent.length === 0 ? (
        <p className="muted" style={{ padding: 0 }}>
          No pages yet. Create one and type / to add headings, lists and callouts.
        </p>
      ) : (
        <div className="recent-grid" ref={grid}>
          {recent.map((n) => (
            <button
              key={n.path}
              className="recent-card"
              onClick={(e) => openFromEvent({ kind: "note", path: n.path }, e)}
              onAuxClick={(e) => e.button === 1 && openFromEvent({ kind: "note", path: n.path }, e)}
            >
              <span className="t">{n.path.split("/").pop()!.replace(/\.(md|base)$/i, "")}</span>
              <span className="s">{/\.base$/i.test(n.path) ? "Database view" : preview(n.content) || "Empty page"}</span>
              <span className="d">{ago(n.mtime)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
