// "Redline": a neon-noir HUD that is starting to lose its grip.
// An original skin inspired by the cyberpsychosis look in cyberpunk fiction:
// alarm red on black, scanlines, chromatic aberration, corrupted text and a
// UI that glitches every so often. All motion is anime.js; under reduced
// motion every hook falls back to a plain fade and the ambient glitches stop.
import { animate, createTimeline, random, scrambleText, stagger } from "animejs";
import type { MotionFn, Skin } from "./types";

const done = (a: { then: (cb: () => void) => unknown }) => new Promise<void>((r) => void a.then(() => r()));
const list = (t: HTMLElement | HTMLElement[]) => (Array.isArray(t) ? t : [t]);

const SPLIT = "-2px 0 rgba(255,42,61,.9), 2px 0 rgba(45,226,230,.75)";
const SPLIT_WIDE = "-6px 0 rgba(255,42,61,.95), 5px 0 rgba(45,226,230,.8)";

/** A cut through an element: random horizontal slices, like a torn video frame. */
function slices(n = 4) {
  return Array.from({ length: n }, () => {
    const top = random(0, 85);
    const h = random(3, 18);
    return `inset(${top}% 0 ${Math.max(0, 100 - top - h)}% 0)`;
  });
}

function fade(el: HTMLElement | HTMLElement[]) {
  return done(animate(el, { opacity: [0, 1], duration: 140 }));
}

/** Elements currently mid-scramble, so a second call never captures the noise as "text". */
const scrambling = new WeakSet<Element>();

/** Text that decodes from noise. Only leaf elements outside the editor. */
function decode(el: Element, duration = 700) {
  if (scrambling.has(el)) return;
  const text = el.textContent ?? "";
  // Only leaf text: never replace markup React or the editor owns.
  if (!text.trim() || el.children.length > 0 || el.closest(".bn-editor")) return;
  scrambling.add(el);
  animate(el, {
    innerHTML: scrambleText({ text, chars: "blocks", from: "left", cursor: "▌", perturbation: 0.4 }),
    duration,
    ease: "outQuad",
    onComplete: () => {
      el.textContent = text;
      scrambling.delete(el);
    },
  });
}

const menuIn: MotionFn = (el, { reduced }) => {
  if (reduced) return fade(el);
  const tl = createTimeline();
  tl.add(el, {
    opacity: [0, 1, 0.4, 1],
    clipPath: ["inset(0 0 100% 0)", "inset(0 0 0% 0)"],
    translateX: [{ to: -4, duration: 40 }, { to: 3, duration: 40 }, { to: 0, duration: 60 }],
    duration: 220,
    ease: "steps(6)",
  });
  tl.add(el, { boxShadow: ["0 0 0 1px rgba(255,42,61,.9), 0 0 28px rgba(255,42,61,.45)", "0 0 0 1px rgba(255,42,61,.35), 0 18px 48px rgba(0,0,0,.6)"], duration: 420, ease: "outQuad" }, 0);
  return done(tl);
};

const menuOut: MotionFn = (el, { reduced }) => {
  if (reduced) return done(animate(el, { opacity: 0, duration: 100 }));
  // CRT collapse: squash to a bright line, then gone.
  const tl = createTimeline();
  tl.add(el, { scaleY: [1, 0.04], filter: ["brightness(1)", "brightness(2.2)"], duration: 110, ease: "inQuad" });
  tl.add(el, { scaleX: [1, 0], opacity: 0, duration: 70, ease: "inQuad" });
  return done(tl);
};

export const redlineSkin: Skin = {
  id: "redline",
  name: "Redline",
  description: "Neon-noir HUD on the edge of a breakdown. Glitches, scanlines and corrupted text.",
  colorScheme: "dark",
  swatch: ["#0d0507", "#120709", "#ff2a3d"],
  motion: {
    deckFocus(el, { reduced }) {
      if (reduced) return;
      // The dossier comes online: the name decodes and the frame flickers.
      const card = el as HTMLElement;
      const name = card.querySelector(".deck-name");
      if (name) decode(name, 520);
      animate(card, { opacity: [0.55, 1, 0.75, 1], duration: 260, ease: "steps(4)" });
    },
    menuIn,
    menuOut,
    dialogIn(el, { reduced }) {
      const [scrim, panel] = list(el);
      if (reduced) return fade([scrim, panel]);
      animate(scrim, { opacity: [0, 1], duration: 180, ease: "steps(4)" });
      // CRT power-on: a line of light that opens into the panel.
      const tl = createTimeline();
      tl.add(panel, {
        opacity: [0, 1],
        scaleY: [0.004, 0.004],
        scaleX: [0.2, 1],
        filter: ["brightness(3)", "brightness(3)"],
        duration: 150,
        ease: "outExpo",
      });
      tl.add(panel, { scaleY: [0.004, 1], duration: 220, ease: "outExpo" });
      tl.add(panel, { filter: ["brightness(3)", "brightness(1)"], duration: 260, ease: "outQuad" }, "<<");
      tl.add(panel, { translateX: [0, -6, 5, -2, 0], duration: 180, ease: "steps(5)" }, "-=120");
      return done(tl);
    },
    dialogOut(el, { reduced }) {
      const [scrim, panel] = list(el);
      if (reduced) return done(animate([scrim, panel], { opacity: 0, duration: 120 }));
      animate(scrim, { opacity: 0, duration: 260, delay: 120, ease: "steps(3)" });
      const tl = createTimeline();
      tl.add(panel, { scaleY: [1, 0.004], filter: ["brightness(1)", "brightness(3)"], duration: 140, ease: "inExpo" });
      tl.add(panel, { scaleX: [1, 0], opacity: [1, 0], duration: 120, ease: "inExpo" });
      return done(tl);
    },
    pageIn(el, { reduced }) {
      if (reduced) return fade(el);
      // The page "boots": sliced and colour-split for a moment, then stable.
      const tl = createTimeline();
      tl.add(el, {
        opacity: [0, 1, 0.2, 1, 0.6, 1],
        clipPath: [...slices(4), "inset(0% 0 0% 0)"],
        translateX: [-10, 8, -4, 2, 0],
        duration: 360,
        ease: "steps(8)",
      });
      tl.add(el, { textShadow: [SPLIT_WIDE, SPLIT, "0 0 0 transparent"], duration: 420, ease: "outQuad" }, 0);
      tl.call(() => {
        (el as HTMLElement).style.clipPath = "";
        (el as HTMLElement).style.textShadow = "";
      });
      // Decode non-editable headings (breadcrumbs, home title).
      document.querySelectorAll(".crumbs .crumb, [data-scramble]").forEach((h) => decode(h, 620));
      return done(tl);
    },
    listIn(els, { reduced }) {
      const items = list(els);
      if (reduced) return fade(items);
      return done(
        animate(items, {
          opacity: [0, 1, 0.3, 1],
          translateX: [-14, 0],
          delay: stagger(26),
          duration: 300,
          ease: "steps(5)",
        }),
      );
    },
    toastIn(el, { reduced }) {
      if (reduced) return fade(el);
      return done(
        animate(el, {
          opacity: [0, 1, 0.5, 1],
          translateY: [16, 0],
          translateX: [{ to: -6, duration: 50 }, { to: 4, duration: 50 }, { to: 0, duration: 60 }],
          textShadow: [SPLIT_WIDE, "0 0 0 transparent"],
          duration: 320,
          ease: "steps(6)",
        }),
      );
    },
    toastOut(el, { reduced }) {
      if (reduced) return done(animate(el, { opacity: 0, duration: 120 }));
      return done(animate(el, { opacity: [1, 0.2, 0.8, 0], clipPath: [...slices(3), "inset(50% 0 50% 0)"], duration: 220, ease: "steps(4)" }));
    },
    headingIn(el) {
      decode(el as HTMLElement);
    },
    press(el, { reduced }) {
      if (reduced) return;
      animate(el, { translateX: [-2, 2, 0], duration: 90, ease: "steps(3)" });
    },

    /**
     * The psychosis: every few seconds something on screen glitches. A word
     * tears, the screen flickers, a scan band rolls past. It never touches the
     * text you are editing, and it pauses while you type.
     */
    ambient(root) {
      let timer = 0;
      let typingUntil = 0;
      let stopped = false;
      const onKey = () => (typingUntil = performance.now() + 2500);
      window.addEventListener("keydown", onKey, true);

      // Rolling scan band.
      const band = document.createElement("div");
      band.className = "rl-band";
      root.appendChild(band);
      const bandAnim = animate(band, {
        translateY: ["-20vh", "120vh"],
        duration: 7000,
        loop: true,
        loopDelay: 5000,
        ease: "linear",
      });

      const targets = () =>
        [
          ...document.querySelectorAll<HTMLElement>(
            ".page-title, .crumbs .crumb, .tree-row .label, .sidebar-section span, .vault-switch .name, .nav-item, .home h1, .recent-card .t, .inspector h3, .base-tab",
          ),
        ].filter((e) => e.offsetParent !== null);

      const glitchOnce = () => {
        const pool = targets();
        if (!pool.length) return;
        const count = random(1, 3);
        for (let i = 0; i < count; i++) {
          const el = pool[random(0, pool.length - 1)];
          const tl = createTimeline({
            onComplete: () => {
              el.style.removeProperty("clip-path");
              el.style.removeProperty("text-shadow");
              el.style.removeProperty("transform");
            },
          });
          tl.add(el, {
            clipPath: [...slices(5), "inset(0% 0 0% 0)"],
            translateX: [0, random(-8, 8), random(-4, 4), 0],
            textShadow: [SPLIT_WIDE, SPLIT, SPLIT_WIDE, "0 0 0 transparent"],
            duration: random(160, 300),
            ease: "steps(6)",
          });
          // Labels outside the editor can also corrupt and recover.
          if (!el.closest(".bn-editor") && el.tagName !== "TEXTAREA" && el.children.length === 0 && Math.random() < 0.5) {
            decode(el, 500);
          }
        }
        // Whole-screen flicker, rarely.
        if (Math.random() < 0.3) {
          animate(document.body, { filter: ["brightness(1)", "brightness(1.6) hue-rotate(-12deg)", "brightness(0.8)", "brightness(1)"], duration: 180, ease: "steps(4)" });
        }
      };

      const schedule = () => {
        if (stopped) return;
        timer = window.setTimeout(() => {
          if (!document.hidden && performance.now() > typingUntil) glitchOnce();
          schedule();
        }, random(4500, 11000));
      };
      schedule();

      return () => {
        stopped = true;
        window.clearTimeout(timer);
        window.removeEventListener("keydown", onKey, true);
        bandAnim.cancel();
        band.remove();
        document.body.style.removeProperty("filter");
      };
    },
  },
};
