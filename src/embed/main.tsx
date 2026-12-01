// The engine page of the native iPhone app. SwiftUI draws every screen; this
// page runs the vault (the same code as the Mac app) and shows the one thing
// that stays web-based: the page editor (and the graph). The app talks to it
// through window.inkwell.call(method, args) and hears back via "events".
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { NotePage } from "../components/NotePage";
import { GraphCanvas } from "../components/GraphCanvas";
import { SkinController } from "../components/SkinController";
import { DatabaseWizard, useDatabaseWizard } from "../components/DatabaseWizard";
import type { Editor } from "../components/editor/schema";
import { DEFAULT_GRAPH } from "../lib/graph/graphData";
import { nativeEvent } from "../lib/backend/native";
import { moveListeners, useVault, type Toast } from "../lib/vault/store";
import { BlockDrag } from "../mobile/BlockDrag";
import { KeyboardToolbar } from "../mobile/KeyboardToolbar";
import { api, useShown } from "./api";
import "../lib/skins/builtins";
import "../styles/app.css";
import "../styles/editor.css";
import "../styles/lists.css";
import "../styles/mobile.css";
import "../styles/iphone.css";
import "../styles/embed.css";
import "../styles/templates.css";
import "../styles/databases.css";
import "../styles/skins/redline.css";
import "../styles/skins/levelup.css";
import "../styles/skins/glam.css";

document.documentElement.classList.add("mobile", "embed");

// ------------------------------------------------------------ the call surface

const toastActions = new Map<number, () => void>();

declare global {
  interface Window {
    inkwell: { call(method: string, args?: Record<string, unknown>): Promise<unknown>; toastAction(id: number): void };
  }
}

window.inkwell = {
  async call(method, args = {}) {
    const fn = api[method];
    if (!fn) throw new Error(`Unknown method ${method}`);
    // Round-trip through JSON so the app always gets plain values.
    const out = await fn(args);
    return out === undefined ? null : JSON.parse(JSON.stringify(out));
  },
  toastAction(id) {
    toastActions.get(id)?.();
    toastActions.delete(id);
  },
};

// ------------------------------------------------------------ events to the app

let changeTimer = 0;
useVault.subscribe((s, prev) => {
  // Lists in the app refresh when the vault changes (debounced while typing).
  if (s.files !== prev.files || s.notes !== prev.notes) {
    clearTimeout(changeTimer);
    changeTimer = window.setTimeout(() => nativeEvent({ type: "changed" }), s.files !== prev.files ? 30 : 400);
  }
  // A link tapped in the page: the app pushes a new screen for it.
  if (s.view !== prev.view) {
    const shown = useShown.getState();
    const v = s.view;
    if (v.kind === "note" && (shown.mode === "graph" || (shown.mode === "page" && v.path !== shown.path))) nativeEvent({ type: "open", path: v.path });
    else if (v.kind === "search") nativeEvent({ type: "search", q: (v as { q?: string }).q ?? "" });
  }
  // Toasts are shown natively.
  if (s.toasts !== prev.toasts) {
    const seen = new Set(prev.toasts.map((t) => t.id));
    for (const t of s.toasts.filter((x: Toast) => !seen.has(x.id))) {
      if (t.action) toastActions.set(t.id, t.action.run);
      nativeEvent({ type: "toast", id: t.id, message: t.message, action: t.action?.label ?? null, tone: t.tone ?? null });
      s.dismissToast(t.id);
    }
  }
});

// The page being shown was renamed or moved: follow it.
moveListeners.add((moved) => {
  const { path, mode } = useShown.getState();
  if (mode !== "page") return;
  const next = moved(path);
  if (next !== path) {
    useShown.setState({ path: next });
    nativeEvent({ type: "moved", from: path, to: next });
  }
});

// ------------------------------------------------------------ what's shown

function PageHost({ path, seq }: { path: string; seq: number }) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const note = useVault((s) => s.notes[path]);
  // The app keeps this screen covered until the page is ready, so build the
  // real editor straight away (no read-only preview first): the page then
  // appears fully rendered instead of flashing its Markdown.
  const needsEditor = !!note && /\.md$/i.test(path);
  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
    if (needsEditor && !editor) return;
    // Two frames so the editor's first layout has painted.
    const id = requestAnimationFrame(() => requestAnimationFrame(() => nativeEvent({ type: "shown", path })));
    const fallback = window.setTimeout(() => nativeEvent({ type: "shown", path }), 120);
    return () => {
      cancelAnimationFrame(id);
      window.clearTimeout(fallback);
    };
  }, [path, seq, editor, needsEditor]);
  return (
    <section className="m-screen m-page-screen e-page">
      <div className="m-scroll" ref={scrollRef}>
        {note ? <NotePage key={path} path={path} mobile editorOut={setEditor} /> : <div className="e-missing">This page is no longer in the vault.</div>}
      </div>
      <BlockDrag editor={editor} scrollRef={scrollRef} />
      <KeyboardToolbar editor={editor} />
    </section>
  );
}

function Engine() {
  const { mode, path, seq } = useShown();
  const vault = useVault((s) => s.vault);
  const wizard = useDatabaseWizard((w) => w.request !== null);
  useEffect(() => {
    nativeEvent({ type: "ready" });
  }, []);
  useEffect(() => {
    if (mode === "graph") requestAnimationFrame(() => nativeEvent({ type: "shown", path: "graph" }));
  }, [mode, seq]);
  return (
    <div className="m-app m-shell e-root" data-mode={mode}>
      <SkinController />
      {wizard && <DatabaseWizard />}
      {vault && mode === "page" && path && <PageHost path={path} seq={seq} />}
      {vault && mode === "graph" && (
        <div className="e-graph">
          <GraphCanvas settings={DEFAULT_GRAPH} />
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Engine />
  </StrictMode>,
);
