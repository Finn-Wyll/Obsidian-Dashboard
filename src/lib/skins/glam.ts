// "Glam": hot pink, glossy and confident. An original skin inspired by the
// Barbie look (no logos, names or artwork from the brand). Motion is bouncy
// and celebratory: springs with real overshoot, sparkles when you create or
// save, and a gloss highlight that sweeps across buttons now and then.
import { animate, random, spring, stagger } from "animejs";
import { anchor, burst } from "./fx";
import type { Skin } from "./types";

const done = (a: { then: (cb: () => void) => unknown }) => new Promise<void>((r) => void a.then(() => r()));
const fade = (el: HTMLElement | HTMLElement[]) => done(animate(el, { opacity: [0, 1], duration: 140 }));
const list = (t: HTMLElement | HTMLElement[]) => (Array.isArray(t) ? t : [t]);
const bouncy = () => spring({ bounce: 0.38, duration: 460 });
const SPARKLE = ["#ff4fb0", "#ffd1ea", "#ffffff", "#ff9bd2", "#e6007e"];

export const glamSkin: Skin = {
  id: "glam",
  name: "Glam",
  description: "Hot pink, glossy and bouncy. Sparkles when you make something.",
  swatch: ["#ffe3f1", "#fff5fa", "#e6007e"],
  motion: {
    deckFocus(el, { reduced }) {
      if (reduced) return;
      // The wardrobe doors swing open a touch, with a sparkle at the hanger.
      const card = el as HTMLElement;
      const doors = card.querySelectorAll<HTMLElement>(".deck-door");
      if (doors.length) animate(doors, { scaleX: [1, 0.9, 1], ease: spring({ stiffness: 180, damping: 11 }) });
      const r = card.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + 10, { className: "fx-glam-sparkle", count: 9, spread: 56, gravity: 12, colors: SPARKLE });
    },
    menuIn(el, { reduced }) {
      if (reduced) return fade(el);
      return done(animate(el, { opacity: [0, 1], scale: [0.82, 1], translateY: [-10, 0], ease: bouncy() }));
    },
    menuOut(el) {
      return done(animate(el, { opacity: 0, scale: 0.92, duration: 130, ease: "inQuad" }));
    },
    dialogIn(el, { reduced }) {
      const [scrim, panel] = list(el);
      animate(scrim, { opacity: [0, 1], duration: 180 });
      if (reduced) return fade(panel);
      return done(animate(panel, { opacity: [0, 1], scale: [0.86, 1], translateY: [24, 0], ease: bouncy() }));
    },
    dialogOut(el) {
      const [scrim, panel] = list(el);
      animate(panel, { opacity: 0, scale: 0.94, translateY: 12, duration: 150, ease: "inQuad" });
      return done(animate(scrim, { opacity: 0, duration: 170 }));
    },
    pageIn(el, { reduced }) {
      if (reduced) return fade(el);
      return done(animate(el, { opacity: [0, 1], translateY: [22, 0], scale: [0.985, 1], ease: bouncy() }));
    },
    listIn(els, { reduced }) {
      const items = list(els);
      if (reduced) return fade(items);
      return done(animate(items, { opacity: [0, 1], translateY: [14, 0], scale: [0.94, 1], delay: stagger(32), ease: bouncy() }));
    },
    toastIn(el, { reduced }) {
      if (reduced) return fade(el);
      const p = (Array.isArray(el) ? el[0] : el).getBoundingClientRect();
      burst(p.left + p.width / 2, p.top, { className: "fx-glam-sparkle", count: 8, spread: 50, gravity: 10, colors: SPARKLE });
      return done(animate(el, { opacity: [0, 1], translateY: [30, 0], scale: [0.8, 1], ease: bouncy() }));
    },
    toastOut(el) {
      return done(animate(el, { opacity: 0, translateY: 16, scale: 0.9, duration: 170, ease: "inQuad" }));
    },
    press(el, { reduced }) {
      if (!reduced) animate(el, { scale: [0.94, 1], ease: bouncy() });
    },

    event(name, origin) {
      if (name === "create") {
        const p = anchor(origin, "top");
        burst(p.x, p.y, { className: "fx-glam-sparkle", count: 18, spread: 120, gravity: 40, colors: SPARKLE });
      } else if (name === "save") {
        const p = anchor(origin, "top");
        burst(p.x, p.y, { className: "fx-glam-sparkle", count: 6, spread: 34, gravity: 8, colors: SPARKLE });
      } else if (name === "delete") {
        const p = anchor(origin);
        burst(p.x, p.y, { className: "fx-glam-heart", count: 8, spread: 60, gravity: 70, colors: ["#ff9bd2", "#e6007e"] });
      }
    },

    /** A gloss highlight sweeps across the main buttons every few seconds. */
    ambient() {
      let timer = 0;
      let stopped = false;
      const sweep = () => {
        const buttons = [...document.querySelectorAll<HTMLElement>(".primary-btn, .m-filled-btn, .vault-badge, .m-vault-badge")].filter(
          (b) => b.offsetParent !== null,
        );
        for (const b of buttons) {
          const shine = document.createElement("span");
          shine.className = "fx-glam-shine";
          b.appendChild(shine);
          animate(shine, { translateX: ["-120%", "320%"], duration: 900, ease: "inOutSine", onComplete: () => shine.remove() });
        }
      };
      const loop = () => {
        if (stopped) return;
        timer = window.setTimeout(() => {
          if (!document.hidden) sweep();
          loop();
        }, random(5000, 9000));
      };
      loop();
      return () => {
        stopped = true;
        window.clearTimeout(timer);
        document.querySelectorAll(".fx-glam-shine").forEach((s) => s.remove());
      };
    },
  },
};
