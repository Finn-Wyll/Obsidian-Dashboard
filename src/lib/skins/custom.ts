import { backend } from "../backend";
import { motionFromManifest, useSkin } from "./registry";
import type { CustomSkinManifest, Skin } from "./types";

/** Loads user skins from the skins folder. Invalid ones are skipped. */
export async function loadCustomSkins() {
  let raw: { id: string; manifest: string; css: string }[] = [];
  try {
    raw = await backend.listCustomSkins();
  } catch {
    raw = [];
  }
  const skins: Skin[] = [];
  for (const r of raw) {
    try {
      const m = JSON.parse(r.manifest) as CustomSkinManifest;
      const id = "custom-" + r.id.replace(/[^\w-]/g, "-");
      skins.push({
        id,
        name: m.name || r.id,
        description: m.description ?? "Custom skin",
        colorScheme: m.colorScheme,
        swatch: m.swatch ?? ["#ddd", "#fff", "#2f6fe4"],
        motion: motionFromManifest(m.motion),
        // Scope the skin's CSS so it only applies while it is active.
        css: r.css,
        custom: true,
      });
    } catch {
      /* skip invalid skin */
    }
  }
  useSkin.getState().setCustom(skins);
}
