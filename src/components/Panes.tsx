// The desktop workspace: one or two panes (split view), each with tabs.
import { Columns, Plus, X } from "@phosphor-icons/react";
import { animate } from "animejs";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { play, prefersReducedMotion } from "../lib/skins/registry";
import { useVault, type View } from "../lib/vault/store";
import {
  activatePane,
  activateTab,
  closePane,
  closeTab,
  moveTab,
  newTab,
  openSplit,
  paneView,
  setRatio,
  tabTitle,
  useTabs,
  type TabState,
} from "../lib/vault/tabs";
import { appleSpring, rubberband } from "../mobile/physics";
import { GraphView } from "./GraphView";
import { Home } from "./Home";
import { Inspector } from "./Inspector";
import { NotePage } from "./NotePage";
import { PageStats } from "./PageStats";
import { TasksView } from "./TasksView";
import { TemplatesView } from "./TemplatesView";
import { CalendarDot, CheckCircle, FileText, Graph, House, Stamp } from "@phosphor-icons/react";

/** A tab being dragged (the browser hides drag data until the drop). */
let draggingTab: { pane: number; id: number } | null = null;
const PAGE_TYPE = "text/x-inkwell-path";

function iconFor(v: View) {
  if (v.kind === "graph") return <Graph size={14} />;
  if (v.kind === "tasks") return <CheckCircle size={14} />;
  if (v.kind === "templates") return <Stamp size={14} />;
  if (v.kind === "home") return <House size={14} />;
  if (v.kind === "note" && /^\d{4}-\d{2}-\d{2}/.test(v.path.split("/").pop() ?? "")) return <CalendarDot size={14} />;
  return <FileText size={14} />;
}

function TabBar({ index }: { index: number }) {
  const pane = useTabs((t) => t.panes[index]);
  const split = useTabs((t) => t.panes.length > 1);
  const activePane = useTabs((t) => t.activePane);
  const live = useVault((s) => s.view);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const seen = useRef(new Set<number>());

  // New tabs grow in from nothing (spring), so it's clear where they appeared.
  useLayoutEffect(() => {
    const els = [...(bar.current?.querySelectorAll<HTMLElement>(".tab") ?? [])];
    for (const el of els) {
      const id = Number(el.dataset.id);
      if (seen.current.has(id)) continue;
      seen.current.add(id);
      if (seen.current.size > els.length || prefersReducedMotion()) continue;
      if (els.length > 1) animate(el, { opacity: [0, 1], scale: [0.92, 1], ease: appleSpring(0.3, 0.9) });
    }
  }, [pane?.tabs.length]);

  if (!pane) return null;
  const viewOfTab = (t: TabState) => (index === activePane && t.id === pane.active ? live : t.history[t.historyIndex]);

  const dropIndex = (e: React.DragEvent) => {
    const tabs = [...(bar.current?.querySelectorAll<HTMLElement>(".tab") ?? [])];
    let i = tabs.length;
    for (let j = 0; j < tabs.length; j++) {
      const r = tabs[j].getBoundingClientRect();
      if (e.clientX < r.left + r.width / 2) {
        i = j;
        break;
      }
    }
    return i;
  };

  return (
    <div
      className="tab-bar"
      ref={bar}
      role="tablist"
      onDragOver={(e) => {
        if (!draggingTab && !e.dataTransfer.types.includes(PAGE_TYPE)) return;
        e.preventDefault();
        setDropAt(dropIndex(e));
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropAt(null)}
      onDrop={(e) => {
        e.preventDefault();
        const at = dropIndex(e);
        setDropAt(null);
        if (draggingTab) moveTab(draggingTab.pane, draggingTab.id, index, at);
        else {
          const path = e.dataTransfer.getData(PAGE_TYPE);
          if (path && /\.(md|base)$/i.test(path)) {
            activatePane(index);
            newTab({ kind: "note", path });
          }
        }
        draggingTab = null;
      }}
      onDoubleClick={(e) => e.target === e.currentTarget && (activatePane(index), newTab())}
    >
      {pane.tabs.map((t, i) => {
        const v = viewOfTab(t);
        const active = t.id === pane.active;
        return (
          <div
            key={t.id}
            data-id={t.id}
            className="tab"
            role="tab"
            aria-selected={active}
            data-pane-active={index === activePane}
            data-drop-before={dropAt === i}
            data-drop-after={dropAt === pane.tabs.length && i === pane.tabs.length - 1}
            draggable
            title={v.kind === "note" ? v.path : tabTitle(v)}
            onDragStart={(e) => {
              draggingTab = { pane: index, id: t.id };
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", tabTitle(v));
            }}
            onDragEnd={() => {
              draggingTab = null;
              setDropAt(null);
            }}
            onMouseDown={(e) => {
              if (e.button === 1) (e.preventDefault(), closeTab(index, t.id));
            }}
            onClick={() => activateTab(index, t.id)}
          >
            <span className="tab-icon">{iconFor(v)}</span>
            <span className="tab-title">{tabTitle(v)}</span>
            <button
              className="tab-close"
              aria-label={`Close ${tabTitle(v)}`}
              onClick={(e) => {
                e.stopPropagation();
                closeTab(index, t.id);
              }}
            >
              <X size={11} weight="bold" />
            </button>
          </div>
        );
      })}
      <button className="icon-btn sm tab-new" title="New tab (⌘T)" onClick={() => (activatePane(index), newTab())}>
        <Plus size={14} />
      </button>
      <span className="tab-spacer" />
      {split ? (
        <button className="icon-btn sm" title="Close this side" onClick={() => closePane(index)}>
          <X size={14} />
        </button>
      ) : (
        <button className="icon-btn sm" title="Split right (⌘⇧\)" onClick={() => openSplit()}>
          <Columns size={15} />
        </button>
      )}
    </div>
  );
}

function PaneView({ index, showTabs }: { index: number; showTabs: boolean }) {
  const activePane = useTabs((t) => t.activePane);
  const panes = useTabs((t) => t.panes);
  const live = useVault((s) => s.view);
  const active = index === activePane;
  const view = active ? live : paneView(index);
  const content = useVault((s) => (view.kind === "note" ? s.notes[view.path]?.content : undefined));
  const ref = useRef<HTMLDivElement>(null);
  const [dropZone, setDropZone] = useState<"split" | "here" | null>(null);

  // While this side isn't the one being edited, follow changes made on the other side.
  const [ver, setVer] = useState(0);
  const lastContent = useRef(content);
  useEffect(() => {
    if (!active && content !== lastContent.current) setVer((v) => v + 1);
    lastContent.current = content;
  }, [content, active]);

  const key = view.kind === "note" ? `${view.id ?? view.path}:${ver}` : view.kind;
  const scrollKey = view.kind === "note" ? (view.id ?? view.path) : view.kind;
  useLayoutEffect(() => {
    ref.current?.scrollTo({ top: 0 });
    if (view.kind !== "note") void play("pageIn", ref.current?.firstElementChild as HTMLElement);
  }, [scrollKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // A tab or sidebar page dragged over the page: drop on the right to split, or here to open.
  const zoneFor = (e: React.DragEvent): "split" | "here" | null => {
    if (!draggingTab && !e.dataTransfer.types.includes(PAGE_TYPE)) return null;
    if (panes.length === 1) {
      const r = e.currentTarget.getBoundingClientRect();
      return e.clientX > r.left + r.width * 0.62 ? "split" : draggingTab ? null : "here";
    }
    return draggingTab && draggingTab.pane === index ? null : "here";
  };

  return (
    <section
      className="pane"
      data-active={active}
      onPointerDownCapture={() => !active && activatePane(index)}
      onDragOverCapture={(e) => {
        const z = zoneFor(e);
        if (z !== dropZone) setDropZone(z);
        if (z) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropZone(null)}
      onDropCapture={(e) => {
        const z = zoneFor(e);
        setDropZone(null);
        if (!z) return;
        e.preventDefault();
        e.stopPropagation();
        const path = e.dataTransfer.getData(PAGE_TYPE);
        if (draggingTab) {
          const t = draggingTab;
          draggingTab = null;
          moveTab(t.pane, t.id, z === "split" ? 1 : index, 99);
        } else if (path && /\.(md|base)$/i.test(path)) {
          if (z === "split") openSplit({ kind: "note", path });
          else (activatePane(index), newTab({ kind: "note", path }));
        }
      }}
    >
      {showTabs && <TabBar index={index} />}
      {view.kind === "graph" ? (
        <div className="pane-graph">
          <GraphView />
        </div>
      ) : (
        <div className="scroller" ref={ref}>
          {view.kind === "note" ? (
            <NotePage key={key} path={view.path} active={active} />
          ) : view.kind === "tasks" ? (
            <TasksView />
          ) : view.kind === "templates" ? (
            <TemplatesView />
          ) : (
            <Home />
          )}
        </div>
      )}
      {dropZone && <div className="pane-drop" data-zone={dropZone} aria-hidden />}
    </section>
  );
}

function Divider() {
  const ratio = useTabs((t) => t.ratio);
  const drag = useRef<{ x0: number; r0: number; w: number } | null>(null);
  return (
    <div
      className="pane-divider"
      role="separator"
      aria-orientation="vertical"
      aria-valuenow={Math.round(ratio * 100)}
      tabIndex={0}
      onPointerDown={(e) => {
        const box = e.currentTarget.parentElement!.getBoundingClientRect();
        drag.current = { x0: e.clientX, r0: ratio, w: box.width };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        let r = d.r0 + (e.clientX - d.x0) / d.w;
        // Resist past the limits instead of stopping dead.
        if (r < 0.2) r = 0.2 - rubberband(0.2 - r, 1, 0.4) * 0.5;
        if (r > 0.8) r = 0.8 + rubberband(r - 0.8, 1, 0.4) * 0.5;
        useTabs.setState({ ratio: r });
      }}
      onPointerUp={() => {
        drag.current = null;
        setRatio(useTabs.getState().ratio);
      }}
      onDoubleClick={() => setRatio(0.5)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") setRatio(ratio - 0.05);
        if (e.key === "ArrowRight") setRatio(ratio + 0.05);
      }}
    />
  );
}

export function Workspace() {
  const panes = useTabs((t) => t.panes);
  const ratio = useTabs((t) => t.ratio);
  const view = useVault((s) => s.view);
  const inspector = useVault((s) => s.inspectorOpen);
  const split = panes.length > 1;
  const showTabs = split || panes[0].tabs.length > 1;
  const isNote = view.kind === "note" && /\.md$/i.test(view.path);
  const box = useRef<HTMLDivElement>(null);
  const wasSplit = useRef(split);

  // The new side slides in from the right, where it came from.
  useLayoutEffect(() => {
    if (split && !wasSplit.current && !prefersReducedMotion()) {
      const el = box.current?.querySelector<HTMLElement>(".pane:last-of-type");
      if (el) animate(el, { opacity: [0, 1], translateX: [40, 0], ease: appleSpring(0.38, 1) });
    }
    wasSplit.current = split;
  }, [split]);

  return (
    <div className="workspace" style={isNote && inspector ? undefined : { gridTemplateColumns: "minmax(0,1fr)" }}>
      <div
        className="panes"
        ref={box}
        data-split={split}
        style={split ? { gridTemplateColumns: `minmax(0, ${ratio}fr) 1px minmax(0, ${1 - ratio}fr)` } : undefined}
      >
        <PaneView index={0} showTabs={showTabs} />
        {split && <Divider />}
        {split && <PaneView index={1} showTabs={showTabs} />}
      </div>
      {isNote && inspector && <Inspector path={(view as { path: string }).path} />}
      {isNote && <PageStats path={(view as { path: string }).path} />}
    </div>
  );
}
