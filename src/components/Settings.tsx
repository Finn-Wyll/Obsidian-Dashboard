import { ArrowClockwise, CheckCircle, FolderOpen, Warning, X } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { backend, isTauri } from "../lib/backend";
import { allSkins, useSkin } from "../lib/skins/registry";
import { loadCustomSkins } from "../lib/skins/custom";
import { useVault } from "../lib/vault/store";
import { Dialog } from "./ui/Dialog";
import { usePrefs, type Prefs } from "../lib/prefs";
import { CALLOUTS } from "./editor/callouts";

export function Settings() {
  const skinId = useSkin((s) => s.skinId);
  const scheme = useSkin((s) => s.scheme);
  const custom = useSkin((s) => s.custom);
  const tools = useVault((s) => s.tools);
  const [dir, setDir] = useState<string | null>(null);
  const close = () => useVault.getState().set({ settingsOpen: false });

  useEffect(() => {
    void backend.skinsDir().then(setDir).catch(() => setDir(null));
  }, []);

  const refreshTools = async () => {
    const t = await backend.toolStatus(true);
    useVault.getState().set({ tools: t });
  };

  return (
    <Dialog onClose={close} label="Settings" className="settings">
      <header>
        <h2>Settings</h2>
        <button className="icon-btn" onClick={close} aria-label="Close settings">
          <X size={16} />
        </button>
      </header>
      <div className="body">
        <h3>Skin</h3>
        <div className="skin-grid">
          {[...allSkins()].map((s) => (
            <button key={s.id} className="skin-card" aria-pressed={s.id === skinId} onClick={() => useSkin.getState().setSkin(s.id)}>
              <div className="swatch" style={{ background: s.swatch[1] }}>
                <div style={{ background: s.swatch[0] }} />
                <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                  <span style={{ height: 8, width: "70%", borderRadius: 3, background: s.swatch[2] }} />
                  <span style={{ height: 5, width: "90%", borderRadius: 3, background: s.swatch[0], opacity: 0.9 }} />
                  <span style={{ height: 5, width: "60%", borderRadius: 3, background: s.swatch[0], opacity: 0.9 }} />
                </div>
              </div>
              <div className="meta">
                <div className="t">{s.name}</div>
                <div className="s">{s.description}</div>
              </div>
            </button>
          ))}
        </div>
        <p className="muted" style={{ padding: "10px 0 0", lineHeight: 1.5 }}>
          Custom skins are folders with a <code className="inline">skin.json</code> and <code className="inline">skin.css</code>. Animations are
          declared in the JSON, so a skin you download can restyle and animate the app but never run code.
          {custom.length > 0 && ` ${custom.length} custom skin${custom.length > 1 ? "s" : ""} loaded.`}
        </p>
        {isTauri && (
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button className="secondary-btn" onClick={() => dir && void backend.reveal(dir)} disabled={!dir}>
              <FolderOpen size={15} /> Open skins folder
            </button>
            <button className="secondary-btn" onClick={() => void loadCustomSkins()}>
              <ArrowClockwise size={15} /> Reload skins
            </button>
          </div>
        )}

        <h3>Appearance</h3>
        <div className="segmented" role="group" aria-label="Appearance">
          {(["system", "light", "dark"] as const).map((m) => (
            <button key={m} aria-pressed={scheme === m} onClick={() => useSkin.getState().setScheme(m)}>
              {m === "system" ? "Match system" : m === "light" ? "Light" : "Dark"}
            </button>
          ))}
        </div>

        <EditorPrefs />

        <h3>Obsidian tools</h3>
        <div className="tool-row">
          {tools.obsidianCli ? <CheckCircle size={18} weight="fill" className="ok" /> : <Warning size={18} />}
          <div>
            <div>Obsidian CLI {tools.obsidianCli ? "found" : "not found"}</div>
            <div className="s">
              {tools.obsidianCli
                ? "Renames and moves go through Obsidian, so every link to the page is updated by Obsidian itself."
                : "Turn it on in Obsidian: Settings, General, Command line interface. Until then Inkwell updates links itself."}
            </div>
          </div>
        </div>
        <div className="tool-row">
          {tools.headless ? <CheckCircle size={18} weight="fill" className="ok" /> : <Warning size={18} />}
          <div>
            <div>Obsidian Headless {tools.headless ? "found" : "not found"}</div>
            <div className="s">
              {tools.headless
                ? "Sync now appears in the sidebar. Don’t also run Obsidian Sync in the desktop app for the same vault on this Mac."
                : "Optional, for Obsidian Sync without the app: npm install -g obsidian-headless, then run ob login in Terminal."}
            </div>
          </div>
        </div>
        <button className="text-btn" onClick={() => void refreshTools()} style={{ marginTop: 4 }}>
          <ArrowClockwise size={14} /> Check again
        </button>
      </div>
    </Dialog>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="pref-row">
      <div className="pref-label">
        <div>{label}</div>
        {hint && <div className="s">{hint}</div>}
      </div>
      <div className="pref-control">{children}</div>
    </div>
  );
}

function Switch<K extends keyof Prefs>({ k, label }: { k: K; label: string }) {
  const on = usePrefs((p) => p[k]) as boolean;
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      className="switch"
      onClick={() => usePrefs.getState().setPref(k, !on as Prefs[K])}
    >
      <span />
    </button>
  );
}

function Segments<K extends keyof Prefs>({ k, options, label }: { k: K; label: string; options: [Prefs[K], string][] }) {
  const value = usePrefs((p) => p[k]);
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, t]) => (
        <button key={String(v)} aria-pressed={value === v} onClick={() => usePrefs.getState().setPref(k, v)}>
          {t}
        </button>
      ))}
    </div>
  );
}

function EditorPrefs() {
  const type = usePrefs((p) => p.calloutType);
  return (
    <>
      <h3>Editor</h3>
      <div className="pref-group">
        <Row label="New callouts" hint="The type /callout starts as. You can change it on any callout.">
          <div className="callout-picker" role="radiogroup" aria-label="Default callout type">
            {CALLOUTS.map((c) => (
              <button
                key={c.type}
                role="radio"
                aria-checked={type === c.type}
                title={c.label}
                aria-label={c.label}
                style={{ ["--callout-color" as string]: `var(--c-${c.type}, var(--c-note))` }}
                onClick={() => usePrefs.getState().setPref("calloutType", c.type)}
              >
                <c.icon size={16} weight="bold" />
              </button>
            ))}
          </div>
        </Row>
        <Row label="Callout title" hint="Start callouts with a title line, like > [!note] Title.">
          <Switch k="calloutTitled" label="Callout title" />
        </Row>
        <Row label="Callouts can fold" hint="Foldable callouts get a chevron, and Obsidian remembers it with + or −.">
          <Segments k="calloutFold" label="Callout folding" options={[["", "No"], ["+", "Open"], ["-", "Closed"]]} />
        </Row>
        <Row label="Toggles start collapsed">
          <Switch k="toggleCollapsed" label="Toggles start collapsed" />
        </Row>
        <Row label="Check spelling">
          <Switch k="spellcheck" label="Check spelling" />
        </Row>
      </div>

      <h3>Pages and vaults</h3>
      <div className="pref-group">
        <Row label="New pages go in" hint="For New page and ⌘N when no folder is picked.">
          <Segments k="newPageIn" label="New pages go in" options={[["current", "Current folder"], ["root", "Vault root"]]} />
        </Row>
        <Row label="Show links panel" hint="The graph and backlinks beside each page, on wider windows.">
          <Switch k="linksPanel" label="Show links panel" />
        </Row>
        <Row label="Skip the vault dashboard" hint="Open the last vault straight away when Inkwell starts.">
          <Switch k="reopenLastVault" label="Skip the vault dashboard" />
        </Row>
      </div>
    </>
  );
}
