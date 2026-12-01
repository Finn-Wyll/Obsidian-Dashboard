// The floating Quick note panel (Mac). Opened with ⌃⌥Space or from the menu
// bar; Return adds the text to today's note and the panel tucks itself away.
import { CheckCircle, CheckSquare, NotePencil } from "@phosphor-icons/react";
import { animate } from "animejs";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { activeSkin, prefersReducedMotion, useEffectiveScheme, useSkin } from "../lib/skins/registry";
import { captureToDaily } from "../lib/vault/capture";
import { rememberedVault } from "../lib/vault/store";
import { isTauri } from "../lib/backend";

async function win() {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow();
}

export function Capture() {
  const [text, setText] = useState("");
  const [task, setTask] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const vault = rememberedVault();
  const scheme = useEffectiveScheme();
  const skinId = useSkin((s) => s.skinId);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.skin = activeSkin().id;
    root.dataset.theme = scheme;
    root.classList.add("capture-window");
  }, [scheme, skinId]);

  const arrive = () => {
    setState("idle");
    setError("");
    input.current?.focus();
    if (panel.current && !prefersReducedMotion())
      animate(panel.current, { opacity: [0, 1], scale: [0.96, 1], translateY: [-6, 0], duration: 260, ease: "out(3)" });
  };

  useEffect(() => {
    arrive();
    if (!isTauri) return;
    let off: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(({ listen }) => listen("capture-show", arrive).then((u) => (off = u)));
    // Clicking elsewhere puts it away, like Spotlight.
    const blur = () => void win().then((w) => w.hide());
    window.addEventListener("blur", blur);
    return () => {
      off?.();
      window.removeEventListener("blur", blur);
    };
  }, []);

  // Grow with the text, up to a few lines.
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 132) + "px";
  }, [text]);

  const hide = () => void win().then((w) => w.hide());

  const save = async () => {
    if (!text.trim() || state === "saving") return;
    if (!vault) {
      setState("error");
      setError("Open a vault in Inkwell first.");
      return;
    }
    setState("saving");
    try {
      const path = await captureToDaily(vault, text, task);
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("capture_saved", { path }).catch(() => {});
      setState("saved");
      setText("");
      setTimeout(hide, 650);
    } catch (e) {
      setState("error");
      setError(String(e));
    }
  };

  return (
    <div className="capture" ref={panel} data-state={state}>
      <div className="capture-row">
        <span className="capture-icon">{state === "saved" ? <CheckCircle size={22} weight="fill" /> : <NotePencil size={22} />}</span>
        <textarea
          ref={input}
          rows={1}
          value={text}
          placeholder={task ? "New task for today" : "Jot something down"}
          aria-label="Quick note"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") (e.preventDefault(), hide());
            else if (e.key === "Enter" && !e.shiftKey) (e.preventDefault(), void save());
            else if (e.key.toLowerCase() === "t" && (e.metaKey || e.ctrlKey)) (e.preventDefault(), setTask((v) => !v));
          }}
        />
      </div>
      <div className="capture-foot">
        <button className="capture-chip" aria-pressed={task} onClick={() => (setTask((v) => !v), input.current?.focus())}>
          <CheckSquare size={14} weight={task ? "fill" : "regular"} /> To-do <kbd>⌘T</kbd>
        </button>
        <span className="capture-where">
          {state === "saved" ? "Added to today’s note" : state === "error" ? error : vault ? `Today’s note in ${vault.split(/[\\/]/).pop()}` : "No vault open yet"}
        </span>
        <span className="capture-keys">
          <kbd>↵</kbd> add <kbd>⇧↵</kbd> new line <kbd>esc</kbd>
        </span>
      </div>
    </div>
  );
}
