// Motion for the default skin. Apple-style: critically damped springs for
// anything that appears, short fades for anything that leaves, transforms and
// opacity only, and plain cross-fades under reduced motion.
import { animate, spring, stagger } from "animejs";
import type { SkinMotion } from "./types";

/** Damping ratio 1.0 (no overshoot), response ~0.3s. */
const settle = () => spring({ bounce: 0, duration: 320 });
/** A touch of bounce, only for things that arrive with momentum (toasts). */
const lively = () => spring({ bounce: 0.18, duration: 380 });

const done = (a: { then: (cb: () => void) => unknown }) => new Promise<void>((r) => void a.then(() => r()));

export const paperMotion: SkinMotion = {
  menuIn(el, { reduced }) {
    if (reduced) return done(animate(el, { opacity: [0, 1], duration: 120, ease: "linear" }));
    return done(
      animate(el, {
        opacity: [0, 1],
        scale: [0.97, 1],
        translateY: [-4, 0],
        ease: settle(),
      }),
    );
  },
  menuOut(el, { reduced }) {
    return done(
      animate(el, {
        opacity: 0,
        ...(reduced ? {} : { scale: 0.98 }),
        duration: 110,
        ease: "outQuad",
      }),
    );
  },
  dialogIn(el, { reduced }) {
    const [scrim, panel] = Array.isArray(el) ? el : [el, el];
    animate(scrim, { opacity: [0, 1], duration: 160, ease: "outQuad" });
    if (reduced) return done(animate(panel, { opacity: [0, 1], duration: 140 }));
    return done(animate(panel, { opacity: [0, 1], scale: [0.96, 1], translateY: [-8, 0], ease: settle() }));
  },
  dialogOut(el) {
    const [scrim, panel] = Array.isArray(el) ? el : [el, el];
    animate(panel, { opacity: 0, scale: 0.98, duration: 120, ease: "outQuad" });
    return done(animate(scrim, { opacity: 0, duration: 140, ease: "outQuad" }));
  },
  pageIn(el, { reduced }) {
    if (reduced) return done(animate(el, { opacity: [0, 1], duration: 140 }));
    return done(animate(el, { opacity: [0, 1], translateY: [6, 0], ease: settle() }));
  },
  listIn(els, { reduced }) {
    const list = Array.isArray(els) ? els : [els];
    if (!list.length) return;
    if (reduced) return done(animate(list, { opacity: [0, 1], duration: 140 }));
    return done(
      animate(list, {
        opacity: [0, 1],
        translateY: [4, 0],
        delay: stagger(18, { start: 0 }),
        ease: settle(),
      }),
    );
  },
  toastIn(el, { reduced }) {
    if (reduced) return done(animate(el, { opacity: [0, 1], duration: 140 }));
    return done(animate(el, { opacity: [0, 1], translateY: [24, 0], scale: [0.96, 1], ease: lively() }));
  },
  toastOut(el, { reduced }) {
    return done(animate(el, { opacity: 0, ...(reduced ? {} : { translateY: 12 }), duration: 160, ease: "inQuad" }));
  },
  headingIn() {},
  press(el, { reduced }) {
    if (reduced) return;
    animate(el, { scale: [0.97, 1], ease: settle() });
  },
};
