/**
 * A skin restyles the whole app (CSS tokens + selectors under
 * :root[data-skin="id"]) and can replace every animation the app plays.
 *
 * The app never animates directly: it calls a named motion hook and the active
 * skin decides what that looks like. Hooks receive the element(s) and return a
 * promise that resolves when the element may be removed (for exits).
 */
export type MotionHook =
  | "menuIn"
  | "menuOut"
  | "dialogIn"
  | "dialogOut"
  | "pageIn"
  | "listIn"
  | "toastIn"
  | "toastOut"
  | "headingIn"
  | "press"
  /** A vault card arriving at the centre of the dashboard deck. */
  | "deckFocus";

export type MotionFn = (targets: HTMLElement | HTMLElement[], ctx: MotionContext) => Promise<void> | void;

export type MotionContext = {
  reduced: boolean;
  /** Where the motion originated (e.g. the trigger button), for anchored transitions. */
  origin?: DOMRect;
};

/** Moments a skin can celebrate or react to. */
export type SkinEvent = "create" | "delete" | "save";

export type SkinMotion = Partial<Record<MotionHook, MotionFn>> & {
  /**
   * Reactions to things the user did (a page created, deleted, saved).
   * `origin` is where on screen it happened, when known. Never called with reduced motion.
   */
  event?: (name: SkinEvent, origin: DOMRect | null) => void;
  /**
   * Long-running effects (ambient glitches, background shaders). Called once
   * when the skin activates; return a cleanup. Never called with reduced motion.
   */
  ambient?: (root: HTMLElement) => () => void;
};

export type Skin = {
  id: string;
  name: string;
  description: string;
  /** Forces a colour scheme, or follows the system when omitted. */
  colorScheme?: "light" | "dark";
  /** Preview colours for the picker: [sidebar, page, accent]. */
  swatch: [string, string, string];
  motion: SkinMotion;
  /** Extra CSS injected while active (custom skins). Built-in skins ship CSS files. */
  css?: string;
  /** True for skins loaded from the user's skins folder. */
  custom?: boolean;
};

/**
 * Custom skins are folders with a `skin.json` + `skin.css`. Motion is
 * declarative so a downloaded skin can never run code:
 *
 * {
 *   "name": "Midnight",
 *   "description": "…",
 *   "colorScheme": "dark",
 *   "swatch": ["#101418", "#151a20", "#5ad1ff"],
 *   "motion": {
 *     "menuIn":  { "opacity": [0, 1], "translateY": [-6, 0], "duration": 260, "ease": "outExpo" },
 *     "pageIn":  { "opacity": [0, 1], "filter": ["blur(6px)", "blur(0px)"], "duration": 420 },
 *     "listIn":  { "opacity": [0, 1], "translateX": [-8, 0], "stagger": 24 }
 *   }
 * }
 */
export type CustomSkinManifest = {
  name: string;
  description?: string;
  colorScheme?: "light" | "dark";
  swatch?: [string, string, string];
  motion?: Partial<Record<MotionHook, Record<string, unknown>>>;
};
