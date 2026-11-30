// "Level Up": comic-panel ink, halftone paper and arcade game-feel.
// An original skin inspired by the comic-book / video-game look of the
// Scott Pilgrim series (no names, characters, logos or artwork from it).
// Motion: panels slam in, menus pop with overshoot, actions score points.
import { animate, createTimeline, random, spring, stagger } from "animejs";
import { anchor, burst, floatWord, shake, spawn } from "./fx";
import type { Skin } from "./types";

const done = (a: { then: (cb: () => void) => unknown }) => new Promise<void>((r) => void a.then(() => r()));
const fade = (el: HTMLElement | HTMLElement[]) => done(animate(el, { opacity: [0, 1], duration: 140 }));
const list = (t: HTMLElement | HTMLElement[]) => (Array.isArray(t) ? t : [t]);
/** Game-feel springs: quick, with a visible overshoot. */
const pop = () => spring({ bounce: 0.45, duration: 380 });

export const levelUpSkin: Skin = {
  id: "levelup",
  name: "Level Up",
  description: "Comic-panel ink and arcade game-feel. Pages slam in, actions score points.",
  colorScheme: "light",
  swatch: ["#ffffff", "#fdfcf7", "#ff2e88"],
  motion: {
    deckFocus(el, { reduced }) {
      if (reduced) return;
      // Save slot selected: a hard pop and a few stars.
      const card = el as HTMLElement;
      animate(card, { scale: [0.92, 1.04, 1], rotate: [-2, 1, 0], duration: 320, ease: "steps(5)" });
      const r = card.getBoundingClientRect();
      burst(r.left + r.width - 24, r.top + 18, { className: "fx-lu-star", count: 6, spread: 46, gravity: 20, colors: ["#ff2e88", "#ffd400", "#2ec4ff"] });
    },
    menuIn(el, { reduced }) {
      if (reduced) return fade(el);
      return done(animate(el, { opacity: [0, 1], scale: [0.6, 1], rotate: [-4, -0.6], ease: pop() }));
    },
    menuOut(el, { reduced }) {
      return done(animate(el, { opacity: 0, ...(reduced ? {} : { scale: 0.85, rotate: 3 }), duration: 120, ease: "inBack" }));
    },
    dialogIn(el, { reduced }) {
      const [scrim, panel] = list(el);
      animate(scrim, { opacity: [0, 1], duration: 140 });
      if (reduced) return fade(panel);
      return done(animate(panel, { opacity: [0, 1], scale: [0.4, 1], rotate: [6, 0], ease: pop() }));
    },
    dialogOut(el) {
      const [scrim, panel] = list(el);
      animate(panel, { scale: 0.7, rotate: -4, opacity: 0, duration: 140, ease: "inBack" });
      return done(animate(scrim, { opacity: 0, duration: 160 }));
    },
    pageIn(el, { reduced }) {
      if (reduced) return fade(el);
      // Panel slam: lands a touch big, then settles, with a small impact shake.
      const tl = createTimeline();
      tl.add(el, { opacity: [0, 1], scale: [1.08, 1], translateY: [-18, 0], duration: 220, ease: "outQuad" });
      tl.add(el, { translateX: [-5, 4, -2, 0], duration: 160, ease: "linear" });
      tl.call(() => {
        el = el as HTMLElement;
        (el as HTMLElement).style.transform = "";
      });
      return done(tl);
    },
    listIn(els, { reduced }) {
      const items = list(els);
      if (reduced) return fade(items);
      return done(
        animate(items, {
          opacity: [0, 1],
          scale: [0.7, 1],
          translateX: [-24, 0],
          rotate: () => [random(-6, 6), 0],
          delay: stagger(35),
          ease: pop(),
        }),
      );
    },
    toastIn(el, { reduced }) {
      if (reduced) return fade(el);
      return done(animate(el, { opacity: [0, 1], scale: [0.3, 1], rotate: [-10, -1.5], ease: pop() }));
    },
    toastOut(el) {
      return done(animate(el, { scale: 0.5, rotate: 8, opacity: 0, duration: 160, ease: "inBack" }));
    },
    press(el, { reduced }) {
      if (!reduced) animate(el, { scale: [0.92, 1], ease: pop() });
    },

    event(name, origin) {
      if (name === "create") {
        const p = anchor(origin, "top");
        floatWord("+1 PAGE", p.x, p.y, "fx-lu-word", 90);
        burst(p.x, p.y, { className: "fx-lu-star", count: 10, spread: 80, colors: ["#ff2e88", "#ffd400", "#2ec4ff"] });
      } else if (name === "delete") {
        const p = anchor(origin);
        const ko = spawn("fx-lu-ko", p.x, p.y, "K.O.!");
        animate(ko, {
          scale: [{ from: 0.2, to: 1.25, duration: 160, ease: "outBack" }, { to: 1, duration: 140 }],
          rotate: [-14, -6],
          opacity: [{ from: 0, to: 1, duration: 80 }, { to: 1, duration: 420 }, { to: 0, duration: 200 }],
          duration: 700,
          onComplete: () => ko.remove(),
        });
        burst(p.x, p.y, { className: "fx-lu-shard", count: 16, spread: 140, gravity: 90, colors: ["#121212", "#ff2e88", "#ffd400"] });
        shake(undefined, 9);
      } else if (name === "save") {
        const p = anchor(origin, "top");
        floatWord("+10", p.x, p.y + 6, "fx-lu-coin", 36);
      }
    },

    /** Combo counter: type in quick bursts and the hit counter climbs. */
    ambient() {
      let combo = 0;
      let last = 0;
      let badge: HTMLElement | null = null;
      let hide = 0;
      const onKey = (e: KeyboardEvent) => {
        if (e.metaKey || e.ctrlKey || e.key.length !== 1) return;
        if (!(e.target as HTMLElement)?.closest?.(".bn-editor")) return;
        const now = performance.now();
        combo = now - last < 650 ? combo + 1 : 1;
        last = now;
        window.clearTimeout(hide);
        hide = window.setTimeout(() => {
          if (badge) {
            const b = badge;
            badge = null;
            animate(b, { opacity: 0, translateY: 12, duration: 220, onComplete: () => b.remove() });
          }
          combo = 0;
        }, 900);
        if (combo < 12) return;
        if (!badge) {
          badge = spawn("fx-lu-combo", window.innerWidth - 24, window.innerHeight - 24);
          animate(badge, { scale: [0.3, 1], rotate: [-12, -4], ease: pop() });
        }
        badge.textContent = `${combo} HIT COMBO!`;
        if (combo % 10 === 0) animate(badge, { scale: [1.35, 1], ease: pop() });
      };
      window.addEventListener("keydown", onKey, true);
      return () => {
        window.removeEventListener("keydown", onKey, true);
        window.clearTimeout(hide);
        badge?.remove();
      };
    },
  },
};
