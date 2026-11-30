import { ArrowSquareOut } from "@phosphor-icons/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { backend } from "../lib/backend";
import { DEFAULT_GRAPH, parseGraphJson, type GraphSettings } from "../lib/graph/graphData";
import { useVault } from "../lib/vault/store";
import { play } from "../lib/skins/registry";
import { GraphCanvas } from "./GraphCanvas";

export function useGraphSettings(): [GraphSettings, (s: GraphSettings) => void] {
  const vault = useVault((s) => s.vault);
  const [settings, setSettings] = useState<GraphSettings>(DEFAULT_GRAPH);
  useEffect(() => {
    if (!vault) return;
    void backend.readConfig(vault.path, "graph.json").then((t) => setSettings(parseGraphJson(t)));
  }, [vault]);
  return [settings, setSettings];
}

/** Filters and forces, shared by the desktop panel and the phone sheet. */
export function GraphControls({
  settings,
  setSettings,
}: {
  settings: GraphSettings;
  setSettings: (s: GraphSettings) => void;
}) {
  const noteCount = useVault((s) => Object.keys(s.notes).filter((p) => p.endsWith(".md")).length);
  const set = <K extends keyof GraphSettings>(k: K, v: GraphSettings[K]) => setSettings({ ...settings, [k]: v });
  return (
    <>
      <input
        type="search"
        placeholder="Search files (path:, tag:, file:)"
        value={settings.search}
        onChange={(e) => set("search", e.target.value)}
        aria-label="Filter the graph"
      />
      <label>
        Tags
        <input type="checkbox" checked={settings.showTags} onChange={(e) => set("showTags", e.target.checked)} />
      </label>
      <label>
        Attachments
        <input type="checkbox" checked={settings.showAttachments} onChange={(e) => set("showAttachments", e.target.checked)} />
      </label>
      <label>
        Existing files only
        <input type="checkbox" checked={settings.hideUnresolved} onChange={(e) => set("hideUnresolved", e.target.checked)} />
      </label>
      <label>
        Orphans
        <input type="checkbox" checked={settings.showOrphans} onChange={(e) => set("showOrphans", e.target.checked)} />
      </label>
      <label>
        Link distance
        <input type="range" min={30} max={500} value={settings.linkDistance} onChange={(e) => set("linkDistance", Number(e.target.value))} />
      </label>
      <label>
        Repel force
        <input type="range" min={0} max={20} step={0.5} value={settings.repelStrength} onChange={(e) => set("repelStrength", Number(e.target.value))} />
      </label>
      <label>
        Center force
        <input type="range" min={0} max={1} step={0.02} value={settings.centerStrength} onChange={(e) => set("centerStrength", Number(e.target.value))} />
      </label>
      {settings.colorGroups.length > 0 && (
        <div className="graph-legend">
          {settings.colorGroups.map((g) => (
            <span key={g.query}>
              <i style={{ background: g.color }} />
              {g.query}
            </span>
          ))}
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
        <span className="muted" style={{ padding: 0, fontSize: 12 }}>
          {noteCount} notes
        </span>
        <button className="text-btn" style={{ height: 26, padding: "0 6px" }} onClick={() => void useVault.getState().openInObsidian()}>
          Open in Obsidian <ArrowSquareOut size={13} />
        </button>
      </div>
    </>
  );
}

export function GraphView() {
  const [settings, setSettings] = useGraphSettings();
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    void play("menuIn", panel.current);
  }, []);
  return (
    <div className="graph-view">
      <GraphCanvas settings={settings} />
      <div className="graph-controls" ref={panel}>
        <GraphControls settings={settings} setSettings={setSettings} />
      </div>
    </div>
  );
}
