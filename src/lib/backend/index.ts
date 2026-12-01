import type { Backend } from "./types";
import { tauriBackend } from "./tauri";
import { demoBackend } from "./demo";
import { isNativeApp, nativeBackend } from "./native";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Mac app (Tauri), native iPhone app (SwiftUI + bridge), or the browser demo. */
export const backend: Backend = isTauri ? tauriBackend : isNativeApp ? nativeBackend : demoBackend;
export { isNativeApp };
export type * from "./types";
