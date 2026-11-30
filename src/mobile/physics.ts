// Gesture physics from Apple's "Designing Fluid Interfaces", on anime.js.
//
// - Springs are specified the Apple way (damping ratio + response) and
//   converted to stiffness/damping, so a gesture's release velocity can be
//   handed to the spring exactly (anime.js resets velocity when a spring is
//   built from bounce/duration, so we never use that form here).
// - Momentum projection decides where a flick lands.
// - Rubber-banding gives soft edges.
import { animate, spring, utils } from "animejs";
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
 * Spring from Apple's parameters.
 * `relativeVelocity` is the gesture velocity divided by the remaining distance
 * (progress per second), which is what the solver's initial velocity means.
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

/** Current on-screen value (the presentation value), for interruptions. */
export function current(el: HTMLElement, prop: "translateX" | "translateY"): number {
  const v = utils.get(el, prop);
  return typeof v === "number" ? v : parseFloat(String(v)) || 0;
}

export function stop(el: HTMLElement | HTMLElement[]) {
  utils.remove(el);
}

export function setX(el: HTMLElement, x: number) {
  utils.set(el, { translateX: x });
}

export function setY(el: HTMLElement, y: number) {
  utils.set(el, { translateY: y });
}

/**
 * Animate a translate to `to`, continuing at the finger's velocity (px/s).
 * Damping 1.0 by default; pass a lower damping only after a real flick.
 */
export function springTo(
  el: HTMLElement,
  prop: "translateX" | "translateY",
  to: number,
  opts: { velocity?: number; response?: number; damping?: number } = {},
) {
  const from = current(el, prop);
  if (prefersReducedMotion()) {
    // Reduced motion: no travel, just settle with a quick cross-fade.
    utils.set(el, { [prop]: to });
    return animate(el, { opacity: [0.6, 1], duration: 160, ease: "linear" });
  }
  const distance = to - from;
  const rel = Math.abs(distance) > 0.5 && opts.velocity ? opts.velocity / distance : 0;
  return animate(el, {
    [prop]: to,
    ease: appleSpring(opts.response ?? 0.38, opts.damping ?? 1, Math.max(-60, Math.min(60, rel))),
  });
}

/** Light haptic tick where the platform supports it (commit / snap moments only). */
export function tick() {
  try {
    navigator.vibrate?.(8);
  } catch {
    /* unsupported */
  }
}
