import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { prefersReducedMotion } from "../lib/skins/registry";
import { current, fadeTo, project, rubberband, setY, springTo, stop, tick, VelocityTracker } from "./physics";

type Detent = "medium" | "large";

/**
 * iOS bottom sheet with medium/large detents.
 * Drag the grabber area: the sheet follows 1:1, resists softly above its top
 * detent, and on release lands on the detent nearest to where the flick is
 * *going* (momentum projection), continuing at the finger's velocity. It
 * enters from the bottom and leaves the same way. The scrim dims in step with
 * the sheet's position.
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
  const g = useRef<null | { y0: number; base: number; id: number; v: VelocityTracker }>(null);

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

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, input, a")) return;
    const el = sheet.current!;
    stop(el); // grab it mid-flight
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    g.current = { y0: e.clientY, base: current(el, "translateY"), id: e.pointerId, v: new VelocityTracker() };
    g.current.v.add(e.clientX, e.clientY);
  };
  const onMove = (e: React.PointerEvent) => {
    const s = g.current;
    if (!s || s.id !== e.pointerId) return;
    s.v.add(e.clientX, e.clientY);
    let y = s.base + (e.clientY - s.y0);
    const top = Math.min(...allowed());
    if (y < top) y = top - rubberband(top - y, height());
    setY(sheet.current!, y);
    syncScrim(y);
  };
  const onUp = (e: React.PointerEvent) => {
    const s = g.current;
    g.current = null;
    if (!s || s.id !== e.pointerId) return;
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

  return createPortal(
    <div className="m-sheet-root">
      <div className="m-scrim" ref={scrim} onClick={() => close()} />
      <div className="m-sheet" ref={sheet} role="dialog" aria-modal="true" aria-label={title}>
        <div className="m-sheet-head" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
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
        <div className="m-sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
