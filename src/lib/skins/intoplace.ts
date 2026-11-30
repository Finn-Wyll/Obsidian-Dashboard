// "Into Place": melted-wax rainbows on black. An original skin inspired by
// Radiohead's "Jigsaw Falling Into Place" and the In Rainbows era (no
// artwork, lyrics or logos). Motion: everything arrives like jigsaw pieces,
// falling from above at a tilt and settling into place; now and then a drop
// of coloured wax runs down from the top edge.
import { animate, createTimeline, random, spring, stagger } from "animejs";
import { anchor, burst, spawn } from "./fx";
import type { Skin } from "./types";

const done = (a: { then: (cb: () => void) => unknown }) => new Promise<void>((r) => void a.then(() => r()));
const fade = (el: HTMLElement | HTMLElement[]) => done(animate(el, { opacity: [0, 1], duration: 160 }));
const list = (t: HTMLElement | HTMLElement[]) => (Array.isArray(t) ? t : [t]);
const one = (t: HTMLElement | HTMLElement[]) => (Array.isArray(t) ? t[0] : t);
/** A piece landing: firm, with a small settle. */
const land = () => spring({ bounce: 0.22, duration: 520 });
/** Melted-wax palette: warm and glossy rather than primary. Kept in sync with intoplace.css. */
export const WAX = ["#e5482f", "#f39a2b", "#f6cf3a", "#5fb86a", "#3a8fd8", "#8a63d8", "#d4549f"];

/** Drop pieces from above, each with its own tilt, then clear the inline transforms. */
function fall(items: HTMLElement[], spread = 60) {
  return done(
    animate(items, {
      opacity: [0, 1],
      translateY: () => [-random(spread * 0.6, spread * 1.6), 0],
      translateX: () => [random(-14, 14), 0],
      rotate: () => [random(-9, 9), 0],
      delay: stagger(45, { from: "first" }),
      ease: land(),
      // Landed: drop the transform and opacity entirely so pieces sit in normal flow.
      onComplete: () =>
        items.forEach((i) => {
          i.style.removeProperty("transform");
          i.style.removeProperty("opacity");
        }),
    }),
  );
}

export const intoPlaceSkin: Skin = {
  id: "intoplace",
  name: "Into Place",
  description: "Wax colours bleeding into the dark. Pages assemble like jigsaw pieces.",
  colorScheme: "dark",
  swatch: ["#1a1411", "#0f0b0a", "#f39a2b"],
  motion: {
    deckFocus(el, { reduced }) {
      if (reduced) return;
      // The piece drops into place: a slight over-rotation, then it seats.
      animate(el as HTMLElement, { rotate: [-5, 1.5, 0], translateY: [-8, 0], ease: spring({ stiffness: 260, damping: 14 }) });
    },
    menuIn(target, { reduced }) {
      const el = one(target);
      if (reduced) return fade(el);
      const items = [...el.querySelectorAll<HTMLElement>(".menu-item, .m-cell")].slice(0, 12);
      animate(el, { opacity: [0, 1], translateY: [-12, 0], rotate: [-2, 0], ease: land() });
      if (items.length) return fall(items, 24);
    },
    menuOut(el) {
      return done(animate(el, { opacity: 0, translateY: 20, rotate: random(-4, 4), duration: 160, ease: "inQuad" }));
    },
    dialogIn(el, { reduced }) {
      const [scrim, panel] = list(el);
      animate(scrim, { opacity: [0, 1], duration: 200 });
      if (reduced) return fade(panel);
      return done(animate(panel, { opacity: [0, 1], translateY: [-80, 0], rotate: [-3, 0], ease: land() }));
    },
    dialogOut(el) {
      const [scrim, panel] = list(el);
      animate(panel, { opacity: 0, translateY: 60, rotate: 3, duration: 220, ease: "inQuad" });
      return done(animate(scrim, { opacity: 0, duration: 220 }));
    },
    pageIn(target, { reduced }) {
      const el = one(target);
      if (reduced) return fade(el);
      // The page assembles: title, properties and the first blocks fall into place.
      const pieces = [
        ...el.querySelectorAll<HTMLElement>(
          ":scope > .page-title, :scope > .page-meta, .bn-editor > .bn-block-group > .bn-block-outer, :scope > h1, :scope > p, :scope > h2, .recent-card",
        ),
      ].slice(0, 16);
      if (!pieces.length) return fade(el);
      el.style.opacity = "1";
      return fall(pieces, 90);
    },
    listIn(els, { reduced }) {
      const items = list(els);
      if (reduced) return fade(items);
      return fall(items, 50);
    },
    toastIn(el, { reduced }) {
      if (reduced) return fade(el);
      return done(animate(el, { opacity: [0, 1], translateY: [-60, 0], rotate: [random(-6, 6), 0], ease: land() }));
    },
    toastOut(el) {
      return done(animate(el, { opacity: 0, translateY: 40, rotate: random(-8, 8), duration: 220, ease: "inQuad" }));
    },
    press(el, { reduced }) {
      if (!reduced) animate(el, { translateY: [2, 0], ease: land() });
    },

    event(name, origin) {
      if (name === "delete") {
        // The piece breaks apart and its fragments fall away.
        const p = anchor(origin);
        burst(p.x, p.y, { className: "fx-ip-piece", count: 12, spread: 70, gravity: 260, colors: WAX });
      } else if (name === "create") {
        const p = anchor(origin, "top");
        const ring = spawn("fx-ip-ring", p.x, p.y);
        animate(ring, { scale: [0.2, 2.6], opacity: [0.9, 0], duration: 700, ease: "outCubic", onComplete: () => ring.remove() });
      }
    },

    /** Every so often, a single drop of wax runs down from the top edge. */
    ambient() {
      let timer = 0;
      let stopped = false;
      const drip = () => {
        const x = random(40, window.innerWidth - 40);
        const color = WAX[random(0, WAX.length - 1)];
        const el = spawn("fx-ip-drip", x, 0);
        el.style.setProperty("--fx-color", color);
        const length = random(60, 180);
        const tl = createTimeline({ onComplete: () => el.remove() });
        tl.add(el, { height: [0, length], duration: random(1600, 2600), ease: "inOutSine" });
        tl.add(el, { opacity: [1, 0], duration: 900, ease: "linear" }, "+=600");
      };
      const loop = () => {
        if (stopped) return;
        timer = window.setTimeout(() => {
          if (!document.hidden) drip();
          loop();
        }, random(8000, 14000));
      };
      loop();
      return () => {
        stopped = true;
        window.clearTimeout(timer);
        document.querySelectorAll(".fx-ip-drip").forEach((d) => d.remove());
      };
    },
  },
};
