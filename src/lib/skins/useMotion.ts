import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { play } from "./registry";
import type { MotionHook } from "./types";

/** Plays an enter hook on mount. */
export function useEnter<T extends HTMLElement>(hook: MotionHook, deps: unknown[] = []): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    void play(hook, ref.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

/**
 * Keeps something mounted until its exit animation finishes.
 * `present` drives intent; `mounted` is what to render.
 */
export function usePresence(present: boolean) {
  const [mounted, setMounted] = useState(present);
  if (present && !mounted) setMounted(true);
  return {
    mounted,
    /** Call from the exit path once the element animated out. */
    unmount: () => setMounted(false),
  };
}
