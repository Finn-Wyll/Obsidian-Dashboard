// Gesture physics from Apple's "Designing Fluid Interfaces".
//
// Springs are specified the Apple way (response + damping ratio), solved
// analytically with the finger's release velocity, sampled into a CSS
// `linear()` easing and played with the Web Animations API. That runs on the
// compositor, so transitions stay smooth even while the main thread is busy
// (mounting an editor, saving), and they stay interruptible: grabbing a moving
// element commits its on-screen (presentation) value and continues from there.
import { spring } from "animejs";
import { prefersReducedMotion } from "../lib/skins/registry";

/** Apple's projection (exponential decay), from the WWDC sample code. */
export function project(velocity: number, decelerationRate = 0.998) {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/** Progressive resistance past a boundary. */
export function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

/**
 * anime.js spring from Apple's parameters, for the few JS-driven animations
 * (skins, the dashboard deck). `relativeVelocity` is progress per second.
 */
export function appleSpring(response = 0.35, dampingRatio = 1, relativeVelocity = 0) {
  const stiffness = Math.pow((2 * Math.PI) / response, 2);
  const damping = (4 * Math.PI * dampingRatio) / response;
  return spring({ mass: 1, stiffness, damping, velocity: relativeVelocity });
}

/** Tracks recent pointer samples so release velocity is accurate. */
export class VelocityTracker {
  private samples: { t: number; x: number; y: number }[] = [];
  add(x: number, y: number, t = performance.now()) {
    this.samples.push({ t, x, y });
    const cutoff = t - 100;
    while (this.samples.length > 2 && this.samples[0].t < cutoff) this.samples.shift();
  }
  /** px per second. */
  velocity() {
    const s = this.samples;
    if (s.length < 2) return { x: 0, y: 0 };
    const a = s[0];
    const b = s[s.length - 1];
    const dt = Math.max(1, b.t - a.t) / 1000;
    return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
  }
  reset() {
    this.samples = [];
  }
}

// ---------------------------------------------------------------- the spring

/**
 * Progress (0 → 1) of a damped spring at time t, starting at rest offset 1
 * with initial velocity v0 (progress per second, positive toward the target).
 */
function springProgress(t: number, response: number, zeta: number, v0: number) {
  const w0 = (2 * Math.PI) / response;
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const B = (zeta * w0 - v0) / wd;
    return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + B * Math.sin(wd * t));
  }
  return 1 - Math.exp(-w0 * t) * (1 + (w0 - v0) * t);
}

const curveCache = new Map<string, { easing: string; duration: number }>();
const supportsLinear = typeof CSS !== "undefined" && CSS.supports?.("animation-timing-function", "linear(0, 1)");

/** CSS easing + duration for a spring, sampled finely enough to be exact on screen. */
export function springCurve(response: number, damping = 1, v0 = 0) {
  const zeta = Math.min(1, Math.max(0.05, damping));
  const v = Math.max(-80, Math.min(80, v0));
  const key = `${response.toFixed(3)}|${zeta.toFixed(3)}|${v.toFixed(1)}`;
  const hit = curveCache.get(key);
  if (hit) return hit;
  // Settle time: when it stays within 0.1% of the target.
  let duration = response * 3;
  for (let t = 0.05; t < 4; t += 0.01) {
    let settled = true;
    for (let s = t; s < t + 0.15; s += 0.01) if (Math.abs(1 - springProgress(s, response, zeta, v)) > 0.001) settled = false;
    if (settled) {
      duration = t;
      break;
    }
  }
  let easing: string;
  if (supportsLinear) {
    const n = 48;
    const pts: string[] = [];
    for (let i = 0; i <= n; i++) pts.push(springProgress((duration * i) / n, response, zeta, v).toFixed(4));
    pts[n] = "1";
    easing = `linear(${pts.join(", ")})`;
  } else {
    easing = zeta < 0.9 ? "cubic-bezier(0.2, 1.1, 0.3, 1)" : "cubic-bezier(0.2, 0.9, 0.25, 1)";
  }
  const out = { easing, duration: duration * 1000 };
  curveCache.set(key, out);
  return out;
}

// ---------------------------------------------------------------- transforms

type Pos = { x: number; y: number };
const pos = new WeakMap<HTMLElement, Pos>();

function presentation(el: HTMLElement): Pos {
  if (!el.getAnimations().length) return pos.get(el) ?? { x: 0, y: 0 };
  const t = getComputedStyle(el).transform;
  if (!t || t === "none") return { x: 0, y: 0 };
  const m = new DOMMatrixReadOnly(t);
  return { x: m.m41, y: m.m42 };
}

function write(el: HTMLElement, p: Pos) {
  pos.set(el, p);
  el.style.transform = p.x || p.y ? `translate3d(${p.x}px, ${p.y}px, 0)` : "";
}

/** Current on-screen value (the presentation value), for interruptions. */
export function current(el: HTMLElement, prop: "translateX" | "translateY"): number {
  const p = presentation(el);
  return prop === "translateX" ? p.x : p.y;
}

/** Freeze any running motion where it is on screen. */
export function stop(els: HTMLElement | HTMLElement[]) {
  for (const el of Array.isArray(els) ? els : [els]) {
    const running = el.getAnimations().filter((a) => (a as Animation & { id: string }).id === "spring");
    if (!running.length) continue;
    const p = presentation(el);
    running.forEach((a) => a.cancel());
    write(el, p);
  }
}

export function setX(el: HTMLElement, x: number) {
  stop(el);
  write(el, { ...(pos.get(el) ?? { x: 0, y: 0 }), x });
}

export function setY(el: HTMLElement, y: number) {
  stop(el);
  write(el, { ...(pos.get(el) ?? { x: 0, y: 0 }), y });
}

type Done = { then: (fn: () => void) => Promise<void> };

/**
 * Spring a translate to `to`, continuing at the finger's velocity (px/s).
 * Damping 1.0 by default; pass a lower damping only after a real flick.
 */
export function springTo(
  el: HTMLElement,
  prop: "translateX" | "translateY",
  to: number,
  opts: { velocity?: number; response?: number; damping?: number } = {},
): Done {
  const from = presentation(el);
  stop(el);
  const target = { ...from, [prop === "translateX" ? "x" : "y"]: to };
  if (prefersReducedMotion()) {
    // Reduced motion: no travel, just a short cross-fade into place.
    write(el, target);
    const a = el.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 160 });
    return { then: (fn) => a.finished.then(fn, fn) };
  }
  const start = prop === "translateX" ? from.x : from.y;
  const distance = to - start;
  if (Math.abs(distance) < 0.5) {
    write(el, target);
    return { then: (fn) => Promise.resolve().then(fn) };
  }
  const rel = opts.velocity ? opts.velocity / distance : 0;
  const { easing, duration } = springCurve(opts.response ?? 0.38, opts.damping ?? 1, rel);
  write(el, target);
  const a = el.animate(
    [{ transform: `translate3d(${from.x}px, ${from.y}px, 0)` }, { transform: `translate3d(${target.x}px, ${target.y}px, 0)` }],
    { duration, easing, id: "spring" },
  );
  return { then: (fn) => a.finished.then(fn, () => {}) };
}

/** Compositor opacity change (dimming layers, scrims), from the current value. */
export function fadeTo(el: HTMLElement, opacity: number, response = 0.38) {
  const now = getComputedStyle(el).opacity;
  el.getAnimations().forEach((a) => a.cancel());
  el.style.opacity = String(opacity);
  if (prefersReducedMotion()) return;
  const { duration } = springCurve(response, 1, 0);
  el.animate([{ opacity: now }, { opacity }], { duration: duration * 0.8, easing: "cubic-bezier(0.25, 0.8, 0.25, 1)" });
}

/** Light haptic tick where the platform supports it (commit / snap moments only). */
export function tick() {
  try {
    navigator.vibrate?.(8);
  } catch {
    /* unsupported */
  }
}
