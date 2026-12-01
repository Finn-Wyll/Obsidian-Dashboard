import { createContext, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useVault, type View } from "../lib/vault/store";
import { prefersReducedMotion } from "../lib/skins/registry";
import { current, fadeTo, project, setX, springTo, stop, tick, VelocityTracker } from "./physics";

/** The stack's width, kept up to date without ever reading layout during a transition. */
let stackWidth = typeof window !== "undefined" ? window.innerWidth : 390;

/** How far the screen underneath sits to the left (iOS parallax). */
const UNDER = 0.3;
const EDGE = 28;

type NavApi = { pop: (velocity?: number) => void; depth: number };
const NavContext = createContext<NavApi>({ pop: () => {}, depth: 0 });
export const useNav = () => useContext(NavContext);

function keyOf(v: View, i: number) {
  return `${i}:${v.kind}:${"id" in v && v.id ? v.id : "path" in v ? v.path : ""}`;
}

/**
 * iOS navigation stack driven by the store's history.
 * - Push: the new screen slides in from the right (critically damped spring)
 *   while the previous one parallaxes left and dims.
 * - Back: the reverse path. Swipe from the left edge to go back; the screen
 *   follows the finger 1:1, and on release momentum projection decides
 *   whether to finish or cancel, continuing at the finger's velocity.
 */
export function NavStack({
  render,
  history,
  index,
}: {
  render: (view: View, backLabel: string | null) => ReactNode;
  /** The stack to show: the live one for the current tab, a saved one for the others. */
  history: View[];
  index: number;
}) {
  const stack = history.slice(0, index + 1);
  const visible = stack.map((v, i) => ({ v, i })).slice(-3);
  const els = useRef(new Map<string, HTMLElement>());
  const dims = useRef(new Map<string, HTMLElement>());
  const prevLen = useRef(stack.length);
  const popping = useRef(false);
  const root = useRef<HTMLDivElement>(null);

  const top = () => {
    const i = stack.length - 1;
    return { el: els.current.get(keyOf(stack[i], i)), dim: dims.current.get(keyOf(stack[i], i)) };
  };
  const under = () => {
    const i = stack.length - 2;
    if (i < 0) return { el: undefined, dim: undefined };
    return { el: els.current.get(keyOf(stack[i], i)), dim: dims.current.get(keyOf(stack[i], i)) };
  };
  const width = () => stackWidth;
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => (stackWidth = e.contentRect.width || stackWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Push animation when the stack grows.
  useLayoutEffect(() => {
    const grew = stack.length > prevLen.current;
    prevLen.current = stack.length;
    popping.current = false;
    const t = top();
    const u = under();
    if (!t.el) return;
    if (!grew || !u.el) {
      setX(t.el, 0);
      return;
    }
    const w = width();
    if (prefersReducedMotion()) {
      setX(t.el, 0);
      setX(u.el, -w * UNDER);
      t.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
      return;
    }
    setX(t.el, w);
    springTo(t.el, "translateX", 0, { response: 0.42 });
    springTo(u.el, "translateX", -w * UNDER, { response: 0.42 });
    if (u.dim) {
      u.dim.style.opacity = "0";
      fadeTo(u.dim, 1, 0.42);
    }
  }, [stack.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const pop = (velocity = 0) => {
    if (stack.length < 2 || popping.current) return;
    popping.current = true;
    const t = top();
    const u = under();
    const w = width();
    const done = () => useVault.getState().back();
    if (!t.el || prefersReducedMotion()) return done();
    springTo(t.el, "translateX", w, { velocity, response: 0.38 }).then(done);
    if (u.el) springTo(u.el, "translateX", 0, { velocity: velocity * UNDER, response: 0.38 });
    if (u.dim) fadeTo(u.dim, 0, 0.38);
  };

  // ---- Interactive edge swipe.
  const gesture = useRef<null | { startX: number; startY: number; claimed: boolean; base: number; id: number; v: VelocityTracker }>(null);

  const onPointerDown = (e: React.PointerEvent) => {
    if (stack.length < 2 || popping.current) return;
    if (e.clientX > EDGE) return;
    const t = top();
    if (!t.el) return;
    // Grab mid-flight: start from where the screen is right now.
    stop(t.el);
    const u = under();
    if (u.el) stop(u.el);
    gesture.current = { startX: e.clientX, startY: e.clientY, claimed: false, base: current(t.el, "translateX"), id: e.pointerId, v: new VelocityTracker() };
    gesture.current.v.add(e.clientX, e.clientY);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    g.v.add(e.clientX, e.clientY);
    if (!g.claimed) {
      // Small hysteresis, then commit to the horizontal gesture.
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dy) > Math.abs(dx) || dx < 0) {
        gesture.current = null;
        return;
      }
      g.claimed = true;
      root.current?.setPointerCapture(e.pointerId);
    }
    const w = width();
    const x = Math.max(0, g.base + dx);
    const p = Math.min(1, x / w);
    const t = top();
    const u = under();
    if (t.el) setX(t.el, x);
    if (u.el) setX(u.el, -w * UNDER * (1 - p));
    if (u.dim) u.dim.style.opacity = String(1 - p);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || !g.claimed || e.pointerId !== g.id) return;
    const t = top();
    if (!t.el) return;
    const w = width();
    const x = current(t.el, "translateX");
    const v = g.v.velocity().x;
    // Where would a flick at this speed come to rest?
    const projected = x + project(v);
    if (projected > w / 2 && v > -200) {
      tick();
      pop(v);
    } else {
      const u = under();
      springTo(t.el, "translateX", 0, { velocity: v, response: 0.35 });
      if (u.el) springTo(u.el, "translateX", -w * UNDER, { velocity: v * UNDER, response: 0.35 });
      if (u.dim) fadeTo(u.dim, 1, 0.35);
    }
  };

  return (
    <NavContext.Provider value={{ pop, depth: stack.length }}>
      <div
        className="m-stack"
        ref={root}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {visible.map(({ v, i }) => {
          const k = keyOf(v, i);
          const isTop = i === stack.length - 1;
          const isUnder = i === stack.length - 2;
          const prev = i > 0 ? stack[i - 1] : null;
          return (
            <div
              key={k}
              className="m-layer"
              data-top={isTop}
              aria-hidden={!isTop}
              style={{ display: isTop || isUnder ? undefined : "none", zIndex: i + 1 }}
              ref={(el) => {
                if (el) els.current.set(k, el);
                else els.current.delete(k);
              }}
            >
              {render(v, prev ? titleOf(prev) : null)}
              <div
                className="m-dim"
                ref={(el) => {
                  if (el) dims.current.set(k, el);
                  else dims.current.delete(k);
                }}
                style={{ opacity: isUnder ? 1 : 0 }}
              />
            </div>
          );
        })}
      </div>
    </NavContext.Provider>
  );
}

export function titleOf(v: View): string {
  const vault = useVault.getState().vault?.name ?? "Vault";
  switch (v.kind) {
    case "home":
      return vault;
    case "folder":
      return v.path.split("/").pop() ?? vault;
    case "note":
      return v.path.split("/").pop()!.replace(/\.(md|base)$/i, "");
    case "graph":
      return "Graph";
    case "search":
      return "Search";
    case "tasks":
      return "Tasks";
    case "templates":
      return "Templates";
  }
}
