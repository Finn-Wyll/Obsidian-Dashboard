import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
} from "d3-force";
import { useEffect, useRef } from "react";
import { buildGraph, type GLink, type GNode, type GraphSettings } from "../lib/graph/graphData";
import { useVault } from "../lib/vault/store";
import { useSkin, prefersReducedMotion, useEffectiveScheme } from "../lib/skins/registry";

type Props = {
  settings: GraphSettings;
  focus?: { path: string; depth: number };
  compact?: boolean;
};

function cssVar(el: HTMLElement, name: string, fallback: string) {
  return getComputedStyle(el).getPropertyValue(name).trim() || fallback;
}

/**
 * Force-directed link graph drawn on canvas. Same model as Obsidian's graph:
 * notes are nodes, links are edges, node size grows with connections.
 * Drag nodes (they stay where you grab them), scroll to pan, pinch or
 * ⌘-scroll to zoom, hover to highlight neighbours, click to open.
 */
export function GraphCanvas({ settings, focus, compact }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const notes = useVault((s) => s.notes);
  const files = useVault((s) => s.files);
  const current = useVault((s) => (s.view.kind === "note" ? s.view.path : ""));
  const skinId = useSkin((s) => s.skinId);
  const scheme = useEffectiveScheme();
  const state = useRef({
    t: { x: 0, y: 0, k: compact ? 0.9 : 0.8 },
    hover: null as GNode | null,
    drag: null as null | { node: GNode; dx: number; dy: number; moved: boolean },
    pan: null as null | { x: number; y: number; tx: number; ty: number; moved: boolean },
    /** Active touch points, for pinch-to-zoom. */
    touches: new Map<number, { x: number; y: number }>(),
    pinch: null as null | { dist: number; k: number; mx: number; my: number; tx: number; ty: number },
    nodes: [] as GNode[],
    links: [] as GLink[],
    sim: null as Simulation<GNode, GLink> | null,
    neighbours: new Map<string, Set<string>>(),
    fade: 0,
    userMoved: false,
    positions: new Map<string, { x: number; y: number }>(),
  });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const st = state.current;
    const { nodes, links } = buildGraph(notes, files, settings, focus);
    // Keep positions across rebuilds so the graph doesn't jump when a note changes.
    for (const n of nodes) {
      const p = st.positions.get(n.id);
      if (p) Object.assign(n, p);
    }
    st.nodes = nodes;
    st.links = links;
    st.neighbours = new Map();
    for (const l of links) {
      const a = String(typeof l.source === "object" ? l.source.id : l.source);
      const b = String(typeof l.target === "object" ? l.target.id : l.target);
      if (!st.neighbours.has(a)) st.neighbours.set(a, new Set());
      if (!st.neighbours.has(b)) st.neighbours.set(b, new Set());
      st.neighbours.get(a)!.add(b);
      st.neighbours.get(b)!.add(a);
    }

    const scale = compact ? 0.75 : 1;
    const sim = forceSimulation<GNode>(nodes)
      .force(
        "link",
        forceLink<GNode, GLink>(links)
          .id((d) => d.id)
          .distance(Math.max(20, settings.linkDistance * 0.36 * scale))
          .strength(Math.min(1, settings.linkStrength) * 0.6),
      )
      .force("charge", forceManyBody<GNode>().strength(-(30 + settings.repelStrength * 14) * scale))
      .force("center", forceCenter(0, 0))
      .force("x", forceX<GNode>(0).strength(settings.centerStrength * 0.08))
      .force("y", forceY<GNode>(0).strength(settings.centerStrength * 0.08))
      .force("collide", forceCollide<GNode>((d) => radius(d) + 4))
      .alphaDecay(prefersReducedMotion() ? 0.2 : 0.028);
    if (st.positions.size) sim.alpha(0.3);
    st.sim = sim;

    let raf = 0;
    const dpr = window.devicePixelRatio || 1;
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, r.width * dpr);
      canvas.height = Math.max(1, r.height * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const colors = {
      node: cssVar(canvas, "--graph-node", "#888"),
      active: cssVar(canvas, "--graph-node-active", "#2f6fe4"),
      edge: cssVar(canvas, "--graph-edge", "rgba(128,128,128,.2)"),
      label: cssVar(canvas, "--graph-label", "#444"),
      tag: cssVar(canvas, "--c-success", "#2e9e5b"),
      bg: cssVar(canvas, "--bg", "#fff"),
      font: cssVar(canvas, "--font-ui", "system-ui"),
      /** Optional skin palette: colour notes by their top-level folder. */
      folders: cssVar(canvas, "--graph-folder-colors", "")
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean),
    };
    const folderColor = (id: string) => {
      if (!colors.folders.length) return null;
      const top = id.includes("/") ? id.slice(0, id.indexOf("/")) : "";
      let h = 0;
      for (const ch of top) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      return colors.folders[h % colors.folders.length];
    };

    function radius(n: GNode) {
      const base = n.kind === "note" ? 4 : 3;
      return (base + Math.sqrt(n.degree) * 1.6) * (compact ? 0.85 : 1);
    }

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      // Until the user pans or zooms, keep the whole graph framed (eased, not snapped).
      if (!st.userMoved && st.nodes.length) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const n of st.nodes) {
          minX = Math.min(minX, n.x!); maxX = Math.max(maxX, n.x!);
          minY = Math.min(minY, n.y!); maxY = Math.max(maxY, n.y!);
        }
        // Leave room for labels, which hang below and to the sides of nodes.
        const padX = compact ? 170 : 260;
        const padY = compact ? 70 : 160;
        const vw = w / dpr, vh = h / dpr;
        const tk = Math.min(compact ? 1.5 : 1.3, Math.max(0.2, Math.min(vw / (maxX - minX + padX), vh / (maxY - minY + padY))));
        const tx = -((minX + maxX) / 2) * tk;
        const ty = -((minY + maxY) / 2) * tk;
        st.t.k += (tk - st.t.k) * 0.12;
        st.t.x += (tx - st.t.x) * 0.12;
        st.t.y += (ty - st.t.y) * 0.12;
      }
      const { x, y, k } = st.t;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.setTransform(dpr * k, 0, 0, dpr * k, w / 2 + x * dpr, h / 2 + y * dpr);
      const hover = st.hover ?? (st.drag ? st.drag.node : null);
      const nb = hover ? st.neighbours.get(hover.id) : null;
      // Ease the highlight in and out rather than snapping.
      st.fade += ((hover ? 1 : 0) - st.fade) * 0.18;
      const dim = st.fade;

      ctx.lineWidth = 1 / k;
      for (const l of st.links) {
        const a = l.source as GNode;
        const b = l.target as GNode;
        const lit = hover && (a.id === hover.id || b.id === hover.id);
        ctx.strokeStyle = lit ? colors.active : colors.edge;
        ctx.globalAlpha = lit ? 1 : 1 - dim * 0.7;
        ctx.beginPath();
        ctx.moveTo(a.x!, a.y!);
        ctx.lineTo(b.x!, b.y!);
        ctx.stroke();
      }
      const labelAlpha = Math.min(1, Math.max(0, (k - 0.55) / 0.35));
      ctx.font = `${12 / Math.max(k, 0.6)}px ${colors.font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (const n of st.nodes) {
        const isHover = hover?.id === n.id;
        const related = isHover || nb?.has(n.id);
        const isCurrent = n.id === (focus?.path ?? current);
        ctx.globalAlpha = hover && !related ? 1 - dim * 0.75 : 1;
        ctx.fillStyle =
          isHover || isCurrent
            ? colors.active
            : n.color ??
              (n.kind === "tag"
                ? colors.tag
                : n.kind === "unresolved"
                  ? colors.edge
                  : (n.kind === "note" && folderColor(n.id)) || colors.node);
        const r = radius(n) * (isHover ? 1.25 : 1);
        ctx.beginPath();
        if (n.kind === "attachment") ctx.rect(n.x! - r, n.y! - r, r * 2, r * 2);
        else ctx.arc(n.x!, n.y!, r, 0, Math.PI * 2);
        ctx.fill();
        if (n.kind === "unresolved") {
          ctx.strokeStyle = colors.node;
          ctx.stroke();
        }
        const showLabel = related || isCurrent || labelAlpha > 0;
        if (showLabel) {
          ctx.globalAlpha = (related || isCurrent ? 1 : labelAlpha) * (hover && !related ? 1 - dim * 0.8 : 1);
          ctx.fillStyle = colors.label;
          ctx.fillText(n.label.length > 32 ? n.label.slice(0, 31) + "…" : n.label, n.x!, n.y! + r + 4 / k);
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    // ---- Pointer handling: 1:1 dragging that respects the grab offset.
    const toWorld = (e: { clientX: number; clientY: number }) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - r.left - r.width / 2 - st.t.x) / st.t.k,
        y: (e.clientY - r.top - r.height / 2 - st.t.y) / st.t.k,
      };
    };
    const hit = (p: { x: number; y: number }) => {
      let best: GNode | null = null;
      let bestD = Infinity;
      for (const n of st.nodes) {
        const d = Math.hypot(n.x! - p.x, n.y! - p.y);
        if (d < radius(n) + 6 / st.t.k && d < bestD) {
          best = n;
          bestD = d;
        }
      }
      return best;
    };
    const pinchState = () => {
      const [a, b] = [...st.touches.values()];
      const r = canvas.getBoundingClientRect();
      return {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        mx: (a.x + b.x) / 2 - r.left - r.width / 2,
        my: (a.y + b.y) / 2 - r.top - r.height / 2,
      };
    };
    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      st.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (st.touches.size === 2) {
        // Second finger: switch from drag/pan to pinch, anchored between the fingers.
        if (st.drag) {
          st.drag.node.fx = null;
          st.drag.node.fy = null;
          st.drag = null;
        }
        st.pan = null;
        const p = pinchState();
        st.pinch = { ...p, k: st.t.k, tx: st.t.x, ty: st.t.y };
        st.userMoved = true;
        return;
      }
      const p = toWorld(e);
      const n = hit(p);
      if (n) {
        st.drag = { node: n, dx: n.x! - p.x, dy: n.y! - p.y, moved: false };
        n.fx = n.x;
        n.fy = n.y;
        sim.alphaTarget(0.25).restart();
      } else {
        st.pan = { x: e.clientX, y: e.clientY, tx: st.t.x, ty: st.t.y, moved: false };
        st.userMoved = true;
      }
    };
    const onMove = (e: PointerEvent) => {
      if (st.touches.has(e.pointerId)) st.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (st.pinch && st.touches.size === 2) {
        const p = pinchState();
        const k = Math.min(4, Math.max(0.15, st.pinch.k * (p.dist / Math.max(1, st.pinch.dist))));
        // Keep the world point under the fingers' midpoint fixed, and follow the midpoint.
        st.t.x = p.mx - ((st.pinch.mx - st.pinch.tx) * k) / st.pinch.k;
        st.t.y = p.my - ((st.pinch.my - st.pinch.ty) * k) / st.pinch.k;
        st.t.k = k;
        return;
      }
      if (st.drag) {
        const p = toWorld(e);
        st.drag.node.fx = p.x + st.drag.dx;
        st.drag.node.fy = p.y + st.drag.dy;
        st.drag.moved = true;
      } else if (st.pan) {
        const dx = e.clientX - st.pan.x;
        const dy = e.clientY - st.pan.y;
        if (Math.hypot(dx, dy) > 3) st.pan.moved = true;
        st.t.x = st.pan.tx + dx;
        st.t.y = st.pan.ty + dy;
      } else {
        const n = hit(toWorld(e));
        st.hover = n;
        canvas.style.cursor = n ? "pointer" : "grab";
      }
    };
    const onUp = (e?: PointerEvent) => {
      if (e) st.touches.delete(e.pointerId);
      if (st.pinch) {
        if (st.touches.size < 2) st.pinch = null;
        return;
      }
      if (st.drag) {
        const { node, moved } = st.drag;
        node.fx = null;
        node.fy = null;
        sim.alphaTarget(0);
        if (!moved && node.kind === "note") useVault.getState().navigate({ kind: "note", path: node.id });
        st.drag = null;
      }
      st.pan = null;
    };
    const onLeave = () => {
      if (!st.drag) st.hover = null;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      st.userMoved = true;
      if (e.ctrlKey || e.metaKey) {
        // Zoom around the pointer, like Maps.
        const r = canvas.getBoundingClientRect();
        const mx = e.clientX - r.left - r.width / 2;
        const my = e.clientY - r.top - r.height / 2;
        const k = Math.min(4, Math.max(0.15, st.t.k * Math.exp(-e.deltaY * 0.01)));
        st.t.x = mx - ((mx - st.t.x) * k) / st.t.k;
        st.t.y = my - ((my - st.t.y) * k) / st.t.k;
        st.t.k = k;
      } else {
        st.t.x -= e.deltaX;
        st.t.y -= e.deltaY;
      }
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    // Double-click empty space to re-frame the graph.
    const onDbl = () => (st.userMoved = false);
    canvas.addEventListener("dblclick", onDbl);

    return () => {
      for (const n of st.nodes) st.positions.set(n.id, { x: n.x ?? 0, y: n.y ?? 0 });
      cancelAnimationFrame(raf);
      sim.stop();
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("dblclick", onDbl);
    };
  }, [notes, files, settings, focus?.path, focus?.depth, current, compact, skinId, scheme]); // eslint-disable-line react-hooks/exhaustive-deps

  return <canvas ref={canvasRef} aria-label="Link graph" role="img" style={{ cursor: "grab" }} />;
}
