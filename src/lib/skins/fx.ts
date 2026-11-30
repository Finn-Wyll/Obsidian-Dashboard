// Throwaway visual effects for skins: floating words, particle bursts,
// screen shake. Every element is fixed-position, ignores input and removes
// itself when its animation ends, so effects can never block or leak.
import { animate, random } from "animejs";

let layer: HTMLDivElement | null = null;

function fxLayer(): HTMLDivElement {
  if (layer && document.body.contains(layer)) return layer;
  layer = document.createElement("div");
  layer.className = "fx-layer";
  layer.setAttribute("aria-hidden", "true");
  document.body.appendChild(layer);
  return layer;
}

/** A point to anchor an effect: the origin's centre, or the middle of the window. */
export function anchor(origin: DOMRect | null, fallback: "center" | "top" = "center") {
  if (origin && origin.width + origin.height > 0) {
    return { x: origin.left + origin.width / 2, y: origin.top + origin.height / 2 };
  }
  return { x: window.innerWidth / 2, y: fallback === "top" ? window.innerHeight * 0.22 : window.innerHeight / 2 };
}

export function spawn(className: string, x: number, y: number, text = ""): HTMLElement {
  const el = document.createElement("div");
  el.className = className;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  fxLayer().appendChild(el);
  return el;
}

/** A word that pops and floats away (e.g. "+1 PAGE"). */
export function floatWord(text: string, x: number, y: number, className: string, rise = 70) {
  const el = spawn(className, x, y, text);
  animate(el, {
    // Centring uses the CSS `translate` property, so this transform stays numeric.
    translateY: [0, -rise],
    scale: [{ from: 0.4, to: 1.15, duration: 180, ease: "outBack" }, { to: 1, duration: 200 }],
    rotate: [random(-8, 8), random(-4, 4)],
    opacity: [{ from: 0, to: 1, duration: 90 }, { to: 1, duration: 520 }, { to: 0, duration: 260 }],
    duration: 870,
    ease: "outCubic",
    onComplete: () => el.remove(),
  });
}

/** Particles flung out from a point, falling with a little gravity. */
export function burst(
  x: number,
  y: number,
  opts: { count?: number; className: string; spread?: number; gravity?: number; colors?: string[] },
) {
  const { count = 14, className, spread = 90, gravity = 60, colors } = opts;
  for (let i = 0; i < count; i++) {
    const el = spawn(className, x, y);
    if (colors) el.style.setProperty("--fx-color", colors[i % colors.length]);
    const angle = (Math.PI * 2 * i) / count + random(-0.3, 0.3, 2);
    const dist = random(spread * 0.45, spread);
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;
    animate(el, {
      translateX: [0, dx],
      translateY: [{ from: 0, to: dy, duration: 420, ease: "outCubic" }, { to: dy + gravity, duration: 380, ease: "inQuad" }],
      rotate: [0, random(-200, 200)],
      scale: [{ from: 0.2, to: random(0.8, 1.3, 2), duration: 160 }, { to: 0, duration: 640, ease: "inQuad" }],
      opacity: [{ from: 1, to: 1, duration: 520 }, { to: 0, duration: 280 }],
      duration: 800,
      delay: random(0, 60),
      onComplete: () => el.remove(),
    });
  }
}

/** Shake an element (default: the whole app) like an impact. */
export function shake(target: HTMLElement = document.getElementById("root")!, strength = 8) {
  animate(target, {
    translateX: [0, -strength, strength * 0.8, -strength * 0.5, strength * 0.3, 0],
    translateY: [0, strength * 0.4, -strength * 0.3, strength * 0.2, 0],
    duration: 380,
    ease: "outQuad",
    onComplete: () => {
      target.style.transform = "";
    },
  });
}
