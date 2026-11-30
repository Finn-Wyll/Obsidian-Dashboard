import { useRef, useState, type ReactNode } from "react";
import { current, project, rubberband, setX, springTo, stop, tick, VelocityTracker } from "./physics";

export type RowAction = { label: string; icon: ReactNode; tone?: "danger" | "neutral"; run: () => void };

const ACTION_W = 74;
let closeOpenRow: (() => void) | null = null;

/**
 * A list row with iOS trailing swipe actions.
 * Highlights on touch-down, tracks the finger 1:1 once the drag is clearly
 * horizontal, resists past the actions, and uses momentum projection to
 * decide between closed, open, and a full swipe that runs the first action.
 */
export function SwipeRow({
  children,
  actions = [],
  onTap,
  label,
}: {
  children: ReactNode;
  actions?: RowAction[];
  onTap: () => void;
  label: string;
}) {
  const content = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [pressed, setPressed] = useState(false);
  const g = useRef<null | { x0: number; y0: number; base: number; mode: "pending" | "swipe" | "scroll"; id: number; v: VelocityTracker }>(null);
  const reveal = actions.length * ACTION_W;

  const settle = (to: number, velocity = 0) => {
    const el = content.current!;
    springTo(el, "translateX", to, { velocity, response: 0.32, damping: Math.abs(velocity) > 700 ? 0.85 : 1 });
    if (to !== 0) {
      if (closeOpenRow && closeOpenRow !== closeThis) closeOpenRow();
      closeOpenRow = closeThis;
    } else if (closeOpenRow === closeThis) closeOpenRow = null;
  };
  function closeThis() {
    if (content.current) springTo(content.current, "translateX", 0, { response: 0.3 });
  }

  const onDown = (e: React.PointerEvent) => {
    const el = content.current!;
    stop(el);
    setPressed(true); // feedback on touch-down, not on release
    g.current = { x0: e.clientX, y0: e.clientY, base: current(el, "translateX"), mode: "pending", id: e.pointerId, v: new VelocityTracker() };
    g.current.v.add(e.clientX, e.clientY);
  };
  const onMove = (e: React.PointerEvent) => {
    const s = g.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x0;
    const dy = e.clientY - s.y0;
    s.v.add(e.clientX, e.clientY);
    if (s.mode === "pending") {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      setPressed(false);
      if (Math.abs(dy) > Math.abs(dx) || !actions.length) {
        s.mode = "scroll";
        return;
      }
      s.mode = "swipe";
      row.current?.setPointerCapture(e.pointerId);
    }
    if (s.mode !== "swipe") return;
    let x = s.base + dx;
    if (x > 0) x = rubberband(x, 80); // nothing on the leading side
    const w = row.current!.clientWidth;
    if (x < -w * 0.9) x = -w * 0.9 - rubberband(-w * 0.9 - x, w);
    setX(content.current!, x);
  };
  const onUp = (e: React.PointerEvent) => {
    const s = g.current;
    g.current = null;
    setPressed(false);
    if (!s || s.id !== e.pointerId) return;
    if (s.mode === "pending") {
      if (s.base !== 0) return settle(0);
      if (closeOpenRow) {
        closeOpenRow();
        closeOpenRow = null;
        return;
      }
      return onTap();
    }
    if (s.mode !== "swipe") return;
    const x = current(content.current!, "translateX");
    const v = s.v.velocity().x;
    const projected = x + project(v, 0.995);
    const w = row.current!.clientWidth;
    if (projected < -w * 0.62 && actions[0]) {
      // Full swipe: carry through and run the primary action.
      tick();
      springTo(content.current!, "translateX", -w, { velocity: v, response: 0.28 }).then(() => actions[0].run());
      return;
    }
    settle(projected < -reveal / 2 ? -reveal : 0, v);
  };

  return (
    <div className="m-swipe" ref={row} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      {actions.length > 0 && (
        <div className="m-swipe-actions" style={{ width: reveal }}>
          {actions.map((a) => (
            <button
              key={a.label}
              className="m-swipe-action"
              data-tone={a.tone ?? "neutral"}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                closeThis();
                a.run();
              }}
            >
              {a.icon}
              <span>{a.label}</span>
            </button>
          ))}
        </div>
      )}
      <div className="m-swipe-content" ref={content} data-pressed={pressed} role="button" aria-label={label}>
        {children}
      </div>
    </div>
  );
}
