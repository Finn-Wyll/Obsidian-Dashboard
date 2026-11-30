import { CaretLeft, CaretRight, GearSix } from "@phosphor-icons/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { backend, isTauri, type VaultInfo } from "../../lib/backend";
import { play } from "../../lib/skins/registry";
import { rememberedVault, useVault, vaultStats } from "../../lib/vault/store";
import icon from "../../../assets/app-icon.png";
import { NewVaultCard, VaultDeck, type DeckItem } from "./VaultDeck";

/** Vault list, with the last opened vault first in line and stats from previous visits. */
export function useVaultDeck() {
  const [vaults, setVaults] = useState<VaultInfo[] | null>(null);
  const reload = () => void backend.knownVaults().then(setVaults).catch(() => setVaults([]));
  useEffect(reload, []);
  const items = useMemo<DeckItem[] | null>(() => {
    if (!vaults) return null;
    const stats = vaultStats();
    const last = rememberedVault();
    return [
      ...vaults.map((v) => ({ kind: "vault" as const, vault: v, stats: stats[v.path], last: v.path === last })),
      { kind: "new" as const },
    ];
  }, [vaults]);
  const initial = Math.max(0, items?.findIndex((i) => i.kind === "vault" && i.last) ?? 0);
  return { items, initial, reload };
}

/** The start page: every vault as a card; the one you used last waits in the middle. */
export function Dashboard() {
  const { items, initial } = useVaultDeck();
  const loading = useVault((s) => s.loading);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [parent, setParent] = useState<string | null>(null);
  const [error, setError] = useState("");
  const head = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (items && head.current) void play("listIn", [...head.current.children] as HTMLElement[]);
  }, [items]);

  const open = async (v: VaultInfo) => {
    setError("");
    try {
      await useVault.getState().openVault(v);
    } catch (e) {
      setError(String(e));
      useVault.getState().set({ loading: false });
    }
  };
  const openFolder = async () => {
    const path = await backend.pickFolder("Open a folder as a vault");
    if (path) await open({ id: path, name: path.split(/[\\/]/).pop() ?? path, path });
  };
  const create = async () => {
    setError("");
    if (!name.trim()) return setError("Give the vault a name.");
    let where = parent;
    if (!where) {
      where = await backend.pickFolder("Choose where to create the vault");
      if (!where) return;
      setParent(where);
    }
    try {
      await open(await backend.createVault(where, name.trim()));
    } catch (e) {
      setError(String(e));
    }
  };

  const vaultCount = items ? items.length - 1 : 0;
  const arrow = (key: "ArrowLeft" | "ArrowRight") => window.dispatchEvent(new KeyboardEvent("keydown", { key }));

  return (
    <div className="dashboard" aria-busy={loading}>
      <header className="dash-bar drag" data-tauri-drag-region>
        <div className="dash-brand" style={isTauri ? { marginLeft: 72 } : undefined}>
          <img src={icon} alt="" />
          <span>Inkwell</span>
        </div>
        <button className="icon-btn no-drag" title="Settings and skins" aria-label="Settings and skins" onClick={() => useVault.getState().set({ settingsOpen: true })}>
          <GearSix size={18} />
        </button>
      </header>
      <div className="dash-head" ref={head}>
        <h1>Your vaults</h1>
        <p>
          {items === null
            ? "Looking for your vaults…"
            : vaultCount
              ? `${vaultCount} vault${vaultCount === 1 ? "" : "s"} from Obsidian. Pick up where you left off.`
              : "No vaults yet. Make one, or open a folder you use in Obsidian."}
        </p>
      </div>
      {items && (
        <VaultDeck
          items={items}
          initial={initial}
          busy={loading}
          onOpen={(v) => void open(v)}
          newCard={
            <NewVaultCard
              creating={creating}
              name={name}
              setName={setName}
              error={error}
              onStart={() => (setCreating(true), setError(""))}
              onCreate={() => void create()}
              onCancel={() => setCreating(false)}
              onOpenFolder={() => void openFolder()}
              canOpenFolder={isTauri}
              createHint={parent ? `Created in ${parent}` : "Next you’ll choose where to put it. Obsidian will list it straight away."}
            />
          }
        />
      )}
      <footer className="dash-foot">
        <button className="icon-btn" aria-label="Previous vault" onClick={() => arrow("ArrowLeft")}>
          <CaretLeft size={16} />
        </button>
        <span>
          Drag, swipe or use <kbd>←</kbd> <kbd>→</kbd> · <kbd>↵</kbd> opens
        </span>
        <button className="icon-btn" aria-label="Next vault" onClick={() => arrow("ArrowRight")}>
          <CaretRight size={16} />
        </button>
      </footer>
      {error && !creating && <p className="dash-error">{error}</p>}
    </div>
  );
}
