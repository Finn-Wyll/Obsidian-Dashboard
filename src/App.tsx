import { currentFolder, prefs } from "./lib/prefs";
import { ArrowSquareOut, BookmarkSimple, CaretLeft, CaretRight, SidebarSimple, SquareHalf } from "@phosphor-icons/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { isTauri } from "./lib/backend";
import { activeSkin, prefersReducedMotion, useSkin, allSkins, play, useEffectiveScheme } from "./lib/skins/registry";
import { loadCustomSkins } from "./lib/skins/custom";
import { rememberedVault, useVault } from "./lib/vault/store";
import { CommandPalette } from "./components/CommandPalette";
import { GraphView } from "./components/GraphView";
import { Home } from "./components/Home";
import { Inspector } from "./components/Inspector";
import { ExportMenu, printPage } from "./components/ExportMenu";
import { MoveDialog } from "./components/MoveDialog";
import { HistoryDialog } from "./components/HistoryDialog";
import { TasksView } from "./components/TasksView";
import { PageStats, toggleFocus, useFocusMode } from "./components/PageStats";
import { openFind } from "./components/FindBar";
import { openDailyNote } from "./lib/vault/daily";
import { bookmarkedPaths, toggleBookmark, useBookmarks } from "./lib/vault/bookmarks";
import { NotePage, saveState } from "./components/NotePage";
import { Settings } from "./components/Settings";
import { Sidebar } from "./components/Sidebar";
import { Toasts } from "./components/ui/Toasts";
import { Dashboard } from "./components/dashboard/Dashboard";
import { MobileApp } from "./mobile/MobileApp";
import { wantsMobileUI } from "./lib/platform";

/** Applies the active skin: data attributes, custom CSS and ambient motion. */
function SkinController() {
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

function SaveIndicator() {
  const [s, setS] = useState(saveState.value);
  useEffect(() => {
    saveState.listeners.add(setS);
    return () => void saveState.listeners.delete(setS);
  }, []);
  return <span className="saved-state" aria-live="polite">{s}</span>;
}

function BookmarkButton({ path }: { path: string }) {
  const on = useBookmarks((b) => bookmarkedPaths(b.items).includes(path));
  return (
    <button className="icon-btn no-drag" title={on ? "Remove bookmark" : "Bookmark this page"} aria-pressed={on} onClick={() => toggleBookmark(path)}>
      <BookmarkSimple size={17} weight={on ? "fill" : "regular"} />
    </button>
  );
}

function Toolbar({ sidebar, toggleSidebar }: { sidebar: boolean; toggleSidebar: () => void }) {
  const view = useVault((s) => s.view);
  const canBack = useVault((s) => s.historyIndex > 0);
  const canForward = useVault((s) => s.historyIndex < s.history.length - 1);
  const inspector = useVault((s) => s.inspectorOpen);
  const crumbs =
    view.kind === "note"
      ? view.path.replace(/\.(md|base)$/i, "").split("/")
      : view.kind === "folder"
        ? view.path.split("/")
        : [view.kind === "graph" ? "Graph" : view.kind === "tasks" ? "Tasks" : "Home"];
  return (
    <header className="toolbar drag" data-tauri-drag-region>
      {!sidebar && (
        <button
          className="icon-btn no-drag"
          title="Show sidebar (⌘\)"
          onClick={toggleSidebar}
          style={isTauri ? { marginLeft: 72 } : undefined}
        >
          <SidebarSimple size={17} />
        </button>
      )}
      <button className="icon-btn no-drag" title="Back (⌘[)" disabled={!canBack} onClick={() => useVault.getState().back()}>
        <CaretLeft size={16} />
      </button>
      <button className="icon-btn no-drag" title="Forward (⌘])" disabled={!canForward} onClick={() => useVault.getState().forward()}>
        <CaretRight size={16} />
      </button>
      <nav className="crumbs" aria-label="Location">
        {crumbs.map((c, i) => (
          <span key={i} style={{ display: "contents" }}>
            {i > 0 && <span className="sep">/</span>}
            <span className="crumb">{c}</span>
          </span>
        ))}
      </nav>
      <div className="spacer" data-tauri-drag-region />
      {view.kind === "note" && (
        <>
          <SaveIndicator />
          <BookmarkButton path={view.path} />
          {/\.md$/i.test(view.path) && <ExportMenu path={view.path} />}
          <button className="text-btn no-drag" onClick={() => void useVault.getState().openInObsidian(view.path)} title="Open this page in Obsidian">
            <ArrowSquareOut size={15} /> Obsidian
          </button>
          <button
            className="icon-btn no-drag"
            title={inspector ? "Hide links panel" : "Show links panel"}
            aria-pressed={inspector}
            onClick={() => useVault.getState().set({ inspectorOpen: !inspector })}
          >
            <SquareHalf size={17} weight={inspector ? "fill" : "regular"} style={{ transform: "scaleX(-1)" }} />
          </button>
        </>
      )}
    </header>
  );
}

function Workspace() {
  const view = useVault((s) => s.view);
  const inspector = useVault((s) => s.inspectorOpen);
  const ref = useRef<HTMLDivElement>(null);
  const key = view.kind === "note" ? (view.id ?? view.path) : view.kind;
  useLayoutEffect(() => {
    ref.current?.scrollTo({ top: 0 });
    if (view.kind !== "note") void play("pageIn", ref.current?.firstElementChild as HTMLElement);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (view.kind === "graph") return <GraphView />;
  return (
    <div className="workspace" style={view.kind === "note" && inspector ? undefined : { gridTemplateColumns: "minmax(0,1fr)" }}>
      <div className="scroller" ref={ref}>
        {view.kind === "note" ? <NotePage key={view.id ?? view.path} path={view.path} /> : view.kind === "tasks" ? <TasksView /> : <Home />}
      </div>
      {view.kind === "note" && inspector && /\.md$/i.test(view.path) && <Inspector path={view.path} />}
      {view.kind === "note" && /\.md$/i.test(view.path) && <PageStats path={view.path} />}
    </div>
  );
}

export default function App() {
  const vault = useVault((s) => s.vault);
  const palette = useVault((s) => s.paletteOpen);
  const settings = useVault((s) => s.settingsOpen);
  const [sidebar, setSidebar] = useState(true);
  const focus = useFocusMode((f) => f.on);
  const [mobile, setMobile] = useState(wantsMobileUI);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 700px)");
    const on = () => setMobile(wantsMobileUI());
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("mobile", mobile);
  }, [mobile]);

  // Esc leaves focus mode (when nothing else wants Esc).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !useFocusMode.getState().on) return;
      if (document.querySelector(".dialog, .menu, .bn-suggestion-menu, .find-bar")) return;
      useFocusMode.setState({ on: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Menu-bar actions and the Quick note panel (Mac).
  useEffect(() => {
    if (!isTauri) return;
    const offs: (() => void)[] = [];
    void import("@tauri-apps/api/event").then(async ({ listen }) => {
      offs.push(await listen("open-today", () => useVault.getState().vault && void openDailyNote()));
      offs.push(await listen("open-tasks", () => useVault.getState().vault && useVault.getState().navigate({ kind: "tasks" })));
      offs.push(await listen("capture-saved", () => useVault.getState().vault && void useVault.getState().rescan()));
    });
    return () => offs.forEach((f) => f());
  }, []);

  // The vault dashboard is the start page; optionally skip straight into the last vault.
  useEffect(() => {
    const last = rememberedVault();
    if (last && prefs().reopenLastVault && !useVault.getState().vault) {
      void useVault
        .getState()
        .openVault({ id: last, name: last.split(/[\\/]/).pop() ?? last, path: last })
        .catch(() => useVault.getState().set({ loading: false }));
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || !useVault.getState().vault) return;
      const s = useVault.getState();
      const k = e.key.toLowerCase();
      if (k === "p" && s.view.kind === "note") {
        e.preventDefault();
        void printPage();
      } else if (k === "k" || k === "o" || k === "p") {
        // ⌘K inside selected text is "add link" in the editor; leave that alone.
        const sel = window.getSelection();
        if (k === "k" && sel && !sel.isCollapsed && (e.target as HTMLElement).closest?.(".bn-editor")) return;
        e.preventDefault();
        s.set({ paletteOpen: !s.paletteOpen });
      } else if (k === "n") {
        e.preventDefault();
        void s.createNote(currentFolder(s.view.kind === "note" ? s.view.path : undefined), "Untitled").then((p) => s.navigate({ kind: "note", path: p }));
      } else if (k === "f" && e.shiftKey) {
        e.preventDefault();
        toggleFocus();
      } else if (k === "f" && !e.shiftKey && s.view.kind === "note") {
        e.preventDefault();
        openFind();
      } else if (k === "t" && !e.shiftKey) {
        e.preventDefault();
        s.navigate({ kind: "tasks" });
      } else if (k === "d" && !e.shiftKey) {
        e.preventDefault();
        void openDailyNote();
      } else if (k === "m" && e.shiftKey) {
        e.preventDefault();
        if (s.view.kind === "note") s.set({ moving: s.view.path });
      } else if (k === "g") {
        e.preventDefault();
        s.navigate({ kind: "graph" });
      } else if (k === "\\") {
        e.preventDefault();
        setSidebar((v) => !v);
      } else if (k === "[") {
        e.preventDefault();
        s.back();
      } else if (k === "]") {
        e.preventDefault();
        s.forward();
      } else if (k === ",") {
        e.preventDefault();
        s.set({ settingsOpen: true });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  void allSkins;
  if (mobile)
    return (
      <>
        <SkinController />
        <MobileApp />
      </>
    );
  return (
    <>
      <SkinController />
      {vault ? (
        <div className="shell" data-sidebar={sidebar ? "shown" : "hidden"} data-focus={focus}>
          {sidebar ? <Sidebar onHide={() => setSidebar(false)} /> : <div />}
          <main className="main">
            <Toolbar sidebar={sidebar} toggleSidebar={() => setSidebar(true)} />
            <Workspace />
          </main>
        </div>
      ) : (
        <Dashboard />
      )}
      {palette && <CommandPalette />}
      {settings && <Settings />}
      <MoveDialog />
      <HistoryDialog />
      <Toasts />
    </>
  );
}
