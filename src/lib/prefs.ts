// Editor and app defaults the user can change in Settings. Stored per device.
import { create } from "zustand";

export type Prefs = {
  /** Callout type a new /callout starts as. */
  calloutType: string;
  /** Whether a new callout gets an editable title line ("> [!note] Title"). */
  calloutTitled: boolean;
  /** "" = always open, "+" = foldable and open, "-" = foldable and closed. */
  calloutFold: "" | "+" | "-";
  /** Whether a new /toggle starts collapsed. */
  toggleCollapsed: boolean;
  /** Where "New page" puts a page when no folder is chosen. */
  newPageIn: "root" | "current";
  /** Show the links panel next to a page by default (desktop). */
  linksPanel: boolean;
  /** Spell checking in the editor. */
  spellcheck: boolean;
  /** Open the last vault directly instead of the vault dashboard. */
  reopenLastVault: boolean;
};

const KEY = "inkwell.prefs";

export const DEFAULT_PREFS: Prefs = {
  calloutType: "note",
  calloutTitled: false,
  calloutFold: "",
  toggleCollapsed: true,
  newPageIn: "current",
  linksPanel: true,
  spellcheck: true,
  reopenLastVault: false,
};

function load(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULT_PREFS;
  }
}

export const usePrefs = create<Prefs & { setPref: <K extends keyof Prefs>(k: K, v: Prefs[K]) => void }>((set, get) => ({
  ...load(),
  setPref(k, v) {
    set({ [k]: v } as Partial<Prefs>);
    const { setPref: _, ...rest } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify(rest));
    } catch {
      /* private mode: keep for this session */
    }
  },
}));

export const prefs = () => usePrefs.getState();

/** The folder of the open note, for "new page next to this one". */
export function currentFolder(viewPath: string | undefined) {
  if (!viewPath || prefs().newPageIn === "root") return "";
  return viewPath.includes("/") ? viewPath.slice(0, viewPath.lastIndexOf("/")) : "";
}
