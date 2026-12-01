// Applies the active skin and colour scheme to the page (shared by the app and
// the iPhone app's engine page).
import { useEffect } from "react";
import { isTauri } from "../lib/backend";
import { activeSkin, prefersReducedMotion, useEffectiveScheme, useSkin } from "../lib/skins/registry";
import { loadCustomSkins } from "../lib/skins/custom";

export function SkinController() {
  const skinId = useSkin((s) => s.skinId);
  const custom = useSkin((s) => s.custom);
  const scheme = useEffectiveScheme();
  useEffect(() => {
    void loadCustomSkins();
  }, []);
  useEffect(() => {
    const skin = activeSkin();
    const root = document.documentElement;
    root.dataset.skin = skin.id;
    // Always explicit, so CSS, native controls, the editor and the window agree.
    root.dataset.theme = scheme;
    if (isTauri) {
      void import("@tauri-apps/api/window")
        .then(({ getCurrentWindow }) => getCurrentWindow().setTheme(skin.colorScheme ?? (useSkin.getState().scheme === "system" ? null : scheme)))
        .catch(() => {});
    }
    let style = document.getElementById("custom-skin") as HTMLStyleElement | null;
    if (skin.css) {
      if (!style) {
        style = document.createElement("style");
        style.id = "custom-skin";
        document.head.appendChild(style);
      }
      style.textContent = skin.css;
    } else style?.remove();
  }, [skinId, scheme, custom]);
  // Ambient effects restart only when the skin itself changes.
  useEffect(() => {
    const skin = activeSkin();
    const stop = !prefersReducedMotion() && skin.motion.ambient ? skin.motion.ambient(document.body) : null;
    return () => stop?.();
  }, [skinId, custom]);
  return null;
}

