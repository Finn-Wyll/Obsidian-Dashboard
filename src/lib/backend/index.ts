import type { Backend } from "./types";
import { tauriBackend } from "./tauri";
import { demoBackend } from "./demo";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const backend: Backend = isTauri ? tauriBackend : demoBackend;
export type * from "./types";
