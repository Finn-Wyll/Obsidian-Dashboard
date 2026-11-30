import { animate, stagger } from "animejs";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { paperMotion } from "./paperMotion";
import type { CustomSkinManifest, MotionContext, MotionHook, Skin, SkinEvent, SkinMotion } from "./types";

export const paperSkin: Skin = {
  id: "paper",
  name: "Paper",
  description: "Clean, quiet and native. Follows your system's light or dark mode.",
  swatch: ["#f6f6f4", "#ffffff", "#2f6fe4"],
  motion: paperMotion,
};

const builtIn: Skin[] = [paperSkin];

export function registerSkin(skin: Skin) {
  const i = builtIn.findIndex((s) => s.id === skin.id);
  if (i >= 0) builtIn[i] = skin;
  else builtIn.push(skin);
}

/** Turn a declarative custom-skin manifest into motion functions (no code execution). */
export function motionFromManifest(m: CustomSkinManifest["motion"]): SkinMotion {
  const out: SkinMotion = {};
  for (const [hook, params] of Object.entries(m ?? {}) as [MotionHook, Record<string, unknown>][]) {
    out[hook] = (targets, ctx) => {
      if (ctx.reduced) return paperMotion[hook]?.(targets, ctx);
      const { stagger: st, ...rest } = params;
      const anim = animate(targets, {
        duration: 280,
        ease: "outExpo",
        ...rest,
        ...(typeof st === "number" ? { delay: stagger(st) } : {}),
      } as Parameters<typeof animate>[1]);
      return new Promise<void>((r) => void anim.then(() => r()));
    };
  }
  return out;
}

const THEME_KEY = "inkwell.skin";
const SCHEME_KEY = "inkwell.scheme";

function read(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

type SkinState = {
  skinId: string;
  scheme: "system" | "light" | "dark";
  custom: Skin[];
  setSkin(id: string): void;
  setScheme(s: "system" | "light" | "dark"): void;
  setCustom(skins: Skin[]): void;
};

export const useSkin = create<SkinState>((set) => ({
  skinId: read(THEME_KEY, "paper"),
  scheme: read(SCHEME_KEY, "system") as SkinState["scheme"],
  custom: [],
  setSkin(id) {
    write(THEME_KEY, id);
    set({ skinId: id });
  },
  setScheme(scheme) {
    write(SCHEME_KEY, scheme);
    set({ scheme });
  },
  setCustom(custom) {
    set({ custom });
  },
}));

export function allSkins(): Skin[] {
  return [...builtIn, ...useSkin.getState().custom];
}

export function activeSkin(): Skin {
  const id = useSkin.getState().skinId;
  return allSkins().find((s) => s.id === id) ?? paperSkin;
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Play a motion hook with the active skin, falling back to the default skin. */
export function play(hook: MotionHook, targets: HTMLElement | HTMLElement[] | null, extra?: Partial<MotionContext>) {
  if (!targets || (Array.isArray(targets) && !targets.length)) return Promise.resolve();
  const ctx: MotionContext = { reduced: prefersReducedMotion(), ...extra };
  const fn = activeSkin().motion[hook] ?? paperMotion[hook];
  try {
    return Promise.resolve(fn?.(targets, ctx));
  } catch {
    return Promise.resolve();
  }
}

let lastSave = 0;

/** Let the active skin react to something the user did. */
export function emitSkinEvent(name: SkinEvent, origin?: Element | DOMRect | null) {
  if (prefersReducedMotion()) return;
  // Saves happen on every pause in typing; celebrate at most every few seconds.
  if (name === "save") {
    const now = Date.now();
    if (now - lastSave < 4000) return;
    lastSave = now;
  }
  const fn = activeSkin().motion.event;
  if (!fn) return;
  const rect = origin instanceof DOMRect ? origin : origin ? origin.getBoundingClientRect() : null;
  try {
    fn(name, rect);
  } catch {
    /* effects must never break the app */
  }
}

function systemDark() {
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches;
}

/**
 * The one colour scheme everything should agree on: the skin's own (when it
 * forces one), else the user's Appearance choice, else the system.
 */
export function effectiveScheme(): "light" | "dark" {
  const forced = activeSkin().colorScheme;
  if (forced) return forced;
  const pref = useSkin.getState().scheme;
  if (pref !== "system") return pref;
  return systemDark() ? "dark" : "light";
}

/** React hook form of effectiveScheme(), updating on skin, setting or system changes. */
export function useEffectiveScheme(): "light" | "dark" {
  useSkin((s) => s.skinId + s.scheme + s.custom.length);
  const [, bump] = useState(0);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => bump((n) => n + 1);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return effectiveScheme();
}
