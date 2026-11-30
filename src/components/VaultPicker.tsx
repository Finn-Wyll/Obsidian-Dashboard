import { FolderOpen, FolderPlus } from "@phosphor-icons/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { backend, isTauri, type VaultInfo } from "../lib/backend";
import { useVault } from "../lib/vault/store";
import { play } from "../lib/skins/registry";
import icon from "../../assets/app-icon.png";

/** First screen: the vaults Obsidian already knows about, plus open/create. */
export function VaultPicker() {
  const [vaults, setVaults] = useState<VaultInfo[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [parent, setParent] = useState<string | null>(null);
  const [error, setError] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const openVault = useVault((s) => s.openVault);
  const loading = useVault((s) => s.loading);

  useEffect(() => {
    void backend.knownVaults().then(setVaults).catch(() => setVaults([]));
  }, []);
  useLayoutEffect(() => {
    if (vaults && list.current) void play("listIn", [...list.current.querySelectorAll<HTMLElement>(".vault-row")]);
  }, [vaults]);

  const open = async (v: VaultInfo) => {
    setError("");
    try {
      await openVault(v);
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
      const v = await backend.createVault(where, name.trim());
      await open(v);
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="picker">
      <div className="picker-brand drag" data-tauri-drag-region>
        <img src={icon} alt="" />
        <h1>Inkwell</h1>
        <p>Write in your Obsidian vault the way you would in Notion. Type / for blocks; everything stays Markdown.</p>
      </div>
      <div className="picker-list" ref={list}>
        <h2>{vaults?.length ? "Your Obsidian vaults" : vaults ? "No vaults found yet" : "Looking for your vaults…"}</h2>
        {vaults?.map((v) => (
          <button key={v.path} className="vault-row" onClick={() => void open(v)} disabled={loading}>
            <span className="vault-badge">{v.name.slice(0, 1).toUpperCase()}</span>
            <span style={{ minWidth: 0 }}>
              <div className="t">{v.name}</div>
              <div className="s">{v.path}</div>
            </span>
          </button>
        ))}
        {creating ? (
          <div>
            <div className="field">
              <label htmlFor="vault-name">Vault name</label>
              <input
                id="vault-name"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void create()}
              />
              <span className="help">{parent ? `Created in ${parent}` : "You’ll choose a folder to put it in next."}</span>
              {error && <span className="error">{error}</span>}
            </div>
            <div className="picker-actions">
              <button className="primary-btn" onClick={() => void create()}>
                Create vault
              </button>
              <button className="secondary-btn" onClick={() => setCreating(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="picker-actions">
            <button className="secondary-btn" onClick={() => void openFolder()} disabled={!isTauri}>
              <FolderOpen size={16} /> Open folder…
            </button>
            <button className="secondary-btn" onClick={() => setCreating(true)}>
              <FolderPlus size={16} /> New vault
            </button>
          </div>
        )}
        {!creating && error && <div className="field"><span className="error">{error}</span></div>}
      </div>
    </div>
  );
}
