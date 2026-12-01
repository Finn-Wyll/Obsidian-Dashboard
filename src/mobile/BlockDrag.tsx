// Drag-to-reorder for the phone editor, modelled on iOS list reordering:
// a grip sits beside the block you're editing; press it and the block lifts,
// follows your finger 1:1 (from where you grabbed it), the blocks around it
// spring aside to open a gap, the page auto-scrolls near the edges, and on
// release the block settles into its slot carrying the finger's velocity.
import { DotsSixVertical } from "@phosphor-icons/react";
import { animate, utils } from "animejs";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { Editor } from "../components/editor/schema";
import { prefersReducedMotion } from "../lib/skins/registry";
import { appleSpring, tick, VelocityTracker } from "./physics";

// ProseMirror owns the block elements and resets any class or inline style we
// put on them, so the drag never touches them directly: each block's offset is
// a CSS variable on the scroller, applied through a temporary stylesheet.
type Offset = { y: number; s: number; lifted?: boolean };

type Drag = {
  id: number;
  el: HTMLElement;
  blockId: string;
  siblings: HTMLElement[];
  index: number;
  target: number;
  tops: number[];
  heights: number[];
  grabOffset: number;
  startScroll: number;
  v: VelocityTracker;
  lastY: number;
  shifts: number[];
  offsets: Offset[];
  sheet: HTMLStyleElement;
  raf: number;
};

const varName = (j: number) => `--bd-y-${j}`;

function write(scroller: HTMLElement, j: number, o: Offset) {
  scroller.style.setProperty(varName(j), `${o.y}px`);
  if (o.lifted) scroller.style.setProperty("--bd-scale", String(o.s));
}

/** Interruptible spring on an offset, starting from its current value. */
function spring(scroller: HTMLElement, j: number, o: Offset, to: Partial<Offset>, response: number, velocity = 0) {
  utils.remove(o);
  if (prefersReducedMotion()) {
    Object.assign(o, to);
    write(scroller, j, o);
    return Promise.resolve();
  }
  const dist = (to.y ?? o.y) - o.y;
  const rel = Math.abs(dist) > 0.5 && velocity ? Math.max(-60, Math.min(60, velocity / dist)) : 0;
  return animate(o, { ...to, ease: appleSpring(response, 1, rel), onUpdate: () => write(scroller, j, o) }).then(() => {});
}

const EDGE = 56;

export function BlockDrag({ editor, scrollRef }: { editor: Editor | null; scrollRef: RefObject<HTMLDivElement | null> }) {
  const [grip, setGrip] = useState<{ top: number; height: number; id: string } | null>(null);
  const [pressed, setPressed] = useState(false);
  const drag = useRef<Drag | null>(null);
  const remeasure = useRef(() => {});

  // Keep the grip beside the block that has the caret.
  useEffect(() => {
    if (!editor) return;
    // Measuring forces layout, so only do it when the caret moves to another
    // block (or the page resizes), and at most once per frame. Typing within a
    // block costs nothing here.
    let lastId = "";
    let raf = 0;
    const schedule = (force = false) => {
      if (force) lastId = "";
      if (!raf) raf = requestAnimationFrame(measure);
    };
    const place = () => schedule();
    remeasure.current = () => schedule(true);
    const measure = () => {
      raf = 0;
      if (drag.current) return;
      const scroller = scrollRef.current;
      const editing = !!document.activeElement?.closest?.(".bn-editor");
      if (!scroller || !editing) {
        lastId = "";
        return setGrip(null);
      }
      let block: { id: string } | undefined;
      try {
        block = editor.getTextCursorPosition().block as { id: string };
      } catch {
        return setGrip(null);
      }
      if (block.id === lastId) return;
      lastId = block.id;
      const el = scroller.querySelector<HTMLElement>(`.bn-block-outer[data-id="${block.id}"]`);
      if (!el) return setGrip(null);
      const content = el.querySelector<HTMLElement>(":scope > .bn-block > .bn-block-content") ?? el;
      const r = content.getBoundingClientRect();
      const s = scroller.getBoundingClientRect();
      setGrip({ top: r.top - s.top + scroller.scrollTop, height: Math.min(r.height, 44), id: block.id });
    };
    const offSel = editor.onSelectionChange(place);
    const offChange = () => {};
    document.addEventListener("focusin", place);
    const blur = () => setTimeout(place, 0);
    document.addEventListener("focusout", blur);
    const ro = new ResizeObserver(() => schedule(true));
    if (scrollRef.current) ro.observe(scrollRef.current);
    return () => {
      offSel?.();
      offChange?.();
      cancelAnimationFrame(raf);
      document.removeEventListener("focusin", place);
      document.removeEventListener("focusout", blur);
      ro.disconnect();
    };
  }, [editor, scrollRef]);

  const contentY = (clientY: number) => {
    const s = scrollRef.current!;
    return clientY - s.getBoundingClientRect().top + s.scrollTop;
  };

  /** Move the siblings that must make room, each with its own interruptible spring. */
  const makeRoom = (d: Drag) => {
    const h = d.heights[d.index];
    d.siblings.forEach((el, j) => {
      if (j === d.index) return;
      let shift = 0;
      if (d.index < j && j <= d.target) shift = -h;
      if (d.target <= j && j < d.index) shift = h;
      if (d.shifts[j] === shift) return;
      d.shifts[j] = shift;
      void el;
      spring(scrollRef.current!, j, d.offsets[j], { y: shift }, 0.28);
    });
  };

  const follow = (clientY: number) => {
    const d = drag.current!;
    const y = contentY(clientY);
    // 1:1 with the finger, keeping the offset where it was grabbed.
    const offset = y - d.grabOffset - d.tops[d.index];
    const o = d.offsets[d.index];
    o.y = offset;
    write(scrollRef.current!, d.index, o);
    const center = d.tops[d.index] + offset + d.heights[d.index] / 2;
    let target = d.index;
    for (let j = 0; j < d.siblings.length; j++) {
      const mid = d.tops[j] + d.heights[j] / 2;
      if (j < d.index && center < mid) {
        target = j;
        break;
      }
      if (j > d.index && center > mid) target = j;
    }
    if (target !== d.target) {
      d.target = target;
      makeRoom(d);
    }
  };

  const autoScroll = () => {
    const d = drag.current;
    const s = scrollRef.current;
    if (!d || !s) return;
    const r = s.getBoundingClientRect();
    // The visible band: below the nav bar, above the writing toolbar / keyboard.
    const top = r.top + 52;
    const bar = document.querySelector(".m-kb")?.getBoundingClientRect().top ?? Infinity;
    const bottom = Math.min(r.bottom, bar, window.visualViewport?.height ?? Infinity);
    let speed = 0;
    if (d.lastY < top + EDGE) speed = -Math.min(14, (top + EDGE - d.lastY) / 5);
    else if (d.lastY > bottom - EDGE) speed = Math.min(14, (d.lastY - (bottom - EDGE)) / 5);
    if (speed) {
      s.scrollTop += speed;
      follow(d.lastY);
    }
    d.raf = requestAnimationFrame(autoScroll);
  };

  const onDown = (e: React.PointerEvent) => {
    if (!editor || !grip || !scrollRef.current) return;
    e.preventDefault(); // keep the caret and keyboard where they are
    const el = scrollRef.current.querySelector<HTMLElement>(`.bn-block-outer[data-id="${grip.id}"]`);
    const group = el?.parentElement;
    if (!el || !group) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setPressed(true);
    const siblings = [...group.children].filter((c): c is HTMLElement => c.classList.contains("bn-block-outer"));
    const scroller = scrollRef.current;
    const sr = scroller.getBoundingClientRect();
    const tops = siblings.map((s) => s.getBoundingClientRect().top - sr.top + scroller.scrollTop);
    const heights = siblings.map((s) => s.getBoundingClientRect().height);
    const index = siblings.indexOf(el);
    drag.current = {
      id: e.pointerId,
      el,
      blockId: grip.id,
      siblings,
      index,
      target: index,
      tops,
      heights,
      grabOffset: contentY(e.clientY) - tops[index],
      startScroll: scroller.scrollTop,
      v: new VelocityTracker(),
      lastY: e.clientY,
      shifts: siblings.map(() => 0),
      offsets: siblings.map((_, j) => ({ y: 0, s: 1, lifted: j === index })),
      sheet: document.createElement("style"),
      raf: 0,
    };
    const sel = (sib: HTMLElement) => `.m-page-screen .bn-block-outer[data-id="${CSS.escape(sib.dataset.id ?? "")}"]`;
    drag.current.sheet.textContent =
      siblings.map((sib, j) => `${sel(sib)}{transform:translateY(var(${varName(j)},0px))}`).join("\n") +
      `\n${sel(el)}{position:relative;z-index:4;border-radius:10px;background:var(--bg);box-shadow:var(--shadow-menu);` +
      `transform:translateY(var(${varName(index)},0px)) scale(var(--bd-scale,1));will-change:transform}` +
      // The grip rides along with the block it lifted.
      `\n.m-drag-grip{transform:translateY(var(${varName(index)},0px)) !important}`;
    document.head.appendChild(drag.current.sheet);
    drag.current.v.add(0, e.clientY);
    // Lift: the block rises toward the finger.
    tick();
    spring(scroller, index, drag.current.offsets[index], { s: 1.025 }, 0.25);
    drag.current.raf = requestAnimationFrame(autoScroll);
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.lastY = e.clientY;
    d.v.add(0, e.clientY);
    follow(e.clientY);
  };

  const finish = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !editor) return;
    drag.current = null;
    cancelAnimationFrame(d.raf);
    setPressed(false);
    // Where the slot is, relative to where the block started.
    let dest = 0;
    if (d.target > d.index) dest = d.tops[d.target] + d.heights[d.target] - (d.tops[d.index] + d.heights[d.index]);
    if (d.target < d.index) dest = d.tops[d.target] - d.tops[d.index];
    const scroller = scrollRef.current!;
    const commit = () => {
      d.offsets.forEach((o, j) => {
        utils.remove(o);
        scroller.style.removeProperty(varName(j));
      });
      scroller.style.removeProperty("--bd-scale");
      d.sheet.remove();
      if (d.target === d.index) return;
      const ref = d.siblings[d.target].dataset.id!;
      const block = editor.getBlock(d.blockId);
      if (!block) return;
      editor.transact(() => {
        editor.removeBlocks([d.blockId]);
        editor.insertBlocks([block as never], ref, d.target > d.index ? "after" : "before");
      });
      try {
        editor.setTextCursorPosition(d.blockId, "end");
      } catch {
        /* block may have been re-created */
      }
      tick();
      remeasure.current();
    };
    if (prefersReducedMotion()) return commit();
    // Settle into the slot, continuing at the finger's speed, and set down.
    const o = d.offsets[d.index];
    const v = d.v.velocity().y;
    utils.remove(o);
    Promise.all([
      animate(o, { y: dest, ease: appleSpring(0.3, 1, Math.abs(dest - o.y) > 0.5 ? Math.max(-60, Math.min(60, v / (dest - o.y))) : 0), onUpdate: () => write(scroller, d.index, o) }),
      animate(o, { s: 1, ease: appleSpring(0.3, 1), onUpdate: () => write(scroller, d.index, o) }),
    ]).then(commit);
  };

  if (!grip) return null;
  return (
    <button
      className="m-drag-grip"
      aria-label="Drag to reorder"
      data-pressed={pressed}
      style={{ top: grip.top + Math.max(0, (grip.height - 32) / 2) }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={finish}
      onPointerCancel={finish}
    >
      <DotsSixVertical size={20} weight="bold" />
    </button>
  );
}
