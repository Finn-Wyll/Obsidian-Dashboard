import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { prefersReducedMotion } from "../lib/skins/registry";
import { current, fadeTo, project, rubberband, setY, springTo, stop, tick, VelocityTracker } from "./physics";

type Detent = "medium" | "large";

/**
 * iOS bottom sheet with medium/large detents.
 * Drag it from anywhere, as on iOS: the header always moves the sheet; in the
 * content, pulling down while it's scrolled to the top moves the sheet down,
 * and pushing up while the sheet isn't fully open expands it; otherwise the
 * content scrolls. The sheet follows 1:1, resists softly above its top detent,
 * and on release lands on the detent nearest to where the flick is *going*
 * (momentum projection), continuing at the finger's velocity. The scrim dims
 * in step with the sheet's position.
 */
export function Sheet({
  title,
  onClose,
  detents = ["medium", "large"],
  initial = "medium",
  children,
  headerRight,
}: {
  title?: string;
  onClose: () => void;
  detents?: Detent[];
  initial?: Detent;
  children: ReactNode;
  headerRight?: ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const body = useRef<HTMLDivElement>(null);
  /** The drag in progress: undecided until it has moved a little and its direction is clear. */
  const g = useRef<null | { x0: number; y0: number; base: number; v: VelocityTracker; fromBody: boolean; claimed: boolean }>(null);

  const height = () => sheet.current?.offsetHeight ?? window.innerHeight * 0.92;
  /** translateY for each detent (0 = fully open at the large detent). */
  const yFor = (d: Detent | "closed") => {
    const h = height();
    if (d === "large") return 0;
    if (d === "medium") return Math.max(0, h - window.innerHeight * 0.52);
    return h;
  };
  const allowed = () => detents.map(yFor);

  const syncScrim = (y: number) => {
    const open = yFor(detents.includes("medium") ? "medium" : "large");
    const p = 1 - Math.min(1, Math.max(0, (y - open) / Math.max(1, yFor("closed") - open)));
    if (scrim.current) {
      scrim.current.getAnimations().forEach((a) => a.cancel());
      scrim.current.style.opacity = String(p);
    }
  };

  const close = (velocity = 0) => {
    if (closing.current) return;
    closing.current = true;
    const el = sheet.current!;
    if (prefersReducedMotion()) {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }).finished.then(onClose);
      fadeTo(scrim.current!, 0);
      return;
    }
    springTo(el, "translateY", yFor("closed"), { velocity, response: 0.32 }).then(onClose);
    fadeTo(scrim.current!, 0, 0.32);
  };

  useLayoutEffect(() => {
    const el = sheet.current!;
    setY(el, yFor("closed"));
    syncScrim(yFor("closed"));
    if (prefersReducedMotion()) {
      setY(el, yFor(initial));
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
      fadeTo(scrim.current!, 1);
      return;
    }
    springTo(el, "translateY", yFor(initial), { response: 0.38 });
    scrim.current!.style.opacity = "0";
    fadeTo(scrim.current!, 1, 0.38);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const begin = (x: number, y: number, target: EventTarget | null) => {
    const t = target as HTMLElement;
    if (t.closest?.("input, textarea, select, [contenteditable]")) return;
    const fromBody = !!t.closest?.(".m-sheet-body");
    const v = new VelocityTracker();
    v.add(x, y);
    g.current = { x0: x, y0: y, base: 0, v, fromBody, claimed: false };
  };

  /** Returns true while the sheet is being dragged (so native scrolling should stop). */
  const follow = (x: number, y: number) => {
    const s = g.current;
    if (!s) return false;
    s.v.add(x, y);
    if (!s.claimed) {
      const dx = x - s.x0;
      const dy = y - s.y0;
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return false;
      const el = sheet.current!;
      const top = Math.min(...allowed());
      const atTop = (body.current?.scrollTop ?? 0) <= 0;
      const vertical = Math.abs(dy) > Math.abs(dx);
      const claim = vertical && (!s.fromBody || (dy > 0 && atTop) || (dy < 0 && current(el, "translateY") > top + 1));
      if (!claim) {
        g.current = null;
        return false;
      }
      stop(el); // grab it mid-flight
      s.claimed = true;
      s.base = current(el, "translateY");
      s.y0 = y;
    }
    let ny = s.base + (y - s.y0);
    const top = Math.min(...allowed());
    if (ny < top) ny = top - rubberband(top - ny, height());
    setY(sheet.current!, ny);
    syncScrim(ny);
    return true;
  };

  const release = () => {
    const s = g.current;
    g.current = null;
    if (!s?.claimed) return;
    const el = sheet.current!;
    const y = current(el, "translateY");
    const v = s.v.velocity().y;
    const projected = y + project(v);
    const targets = [...allowed(), yFor("closed")];
    const target = targets.reduce((a, b) => (Math.abs(b - projected) < Math.abs(a - projected) ? b : a));
    if (target === yFor("closed")) return close(v);
    // A little bounce only when the sheet was flicked.
    const flicked = Math.abs(v) > 600;
    if (target !== y) tick();
    springTo(el, "translateY", target, { velocity: v, response: 0.3, damping: flicked ? 0.82 : 1 });
    fadeTo(scrim.current!, 1, 0.3);
  };

  // Touch: non-passive, so a drag that belongs to the sheet can stop the
  // content from scrolling before iOS starts to.
  useEffect(() => {
    const el = sheet.current!;
    const start = (e: TouchEvent) => e.touches.length === 1 && begin(e.touches[0].clientX, e.touches[0].clientY, e.target);
    const move = (e: TouchEvent) => {
      if (e.touches.length === 1 && follow(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault();
    };
    const end = () => release();
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  });

  // Mouse and pen (and the desktop preview) use pointer events.
  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    begin(e.clientX, e.clientY, e.target);
  };
  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" || !g.current) return;
    if (follow(e.clientX, e.clientY) && !(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId))
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onUp = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    release();
  };

  return createPortal(
    <div className="m-sheet-root">
      <div className="m-scrim" ref={scrim} onClick={() => close()} />
      <div
        className="m-sheet"
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <div className="m-sheet-head">
          <div className="m-grabber" />
          {(title || headerRight) && (
            <div className="m-sheet-titlebar">
              <span className="m-sheet-title">{title}</span>
              <span className="m-sheet-right">
                {headerRight ?? (
                  <button className="m-text-btn" onClick={() => close()}>
                    Done
                  </button>
                )}
              </span>
            </div>
          )}
        </div>
        <div className="m-sheet-body" ref={body}>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
