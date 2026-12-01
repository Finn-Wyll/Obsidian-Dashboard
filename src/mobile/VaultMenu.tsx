// The vault button on Today: switch vault, settings, Obsidian.
import { ArrowSquareOut, CheckCircle, CloudArrowUp, Gear, SquaresFour } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { backend, type VaultInfo } from "../lib/backend";
import { useVault } from "../lib/vault/store";
import { Sheet } from "./Sheet";

export function VaultMenu({ onClose }: { onClose: () => void }) {
  const vault = useVault((s) => s.vault)!;
  const tools = useVault((s) => s.tools);
  const pages = useVault((s) => s.files.filter((f) => f.kind === "file" && /\.md$/i.test(f.path)).length);
  const [vaults, setVaults] = useState<VaultInfo[]>([]);
  useEffect(() => {
    void backend.knownVaults().then(setVaults).catch(() => setVaults([]));
  }, []);
  const s = useVault.getState();
  const go = (fn: () => void) => () => {
    onClose();
    setTimeout(fn, 60);
  };
  return (
    <Sheet title={vault.name} onClose={onClose} detents={["medium", "large"]}>
      <p className="m-sheet-sub">
        {pages} page{pages === 1 ? "" : "s"}
      </p>
      {vaults.length > 1 && (
        <>
          <div className="m-group-label">Vaults</div>
          <div className="m-group">
            {vaults.map((v) => (
              <button
                key={v.path}
                className="m-cell"
                onClick={go(() => {
                  if (v.path !== vault.path) void s.openVault(v).catch((e) => s.toast({ message: String(e), tone: "error" }));
                })}
              >
                <span className="m-vault-mono small">{v.name.slice(0, 1).toUpperCase()}</span>
                <span className="m-cell-title">{v.name}</span>
                {v.path === vault.path && <CheckCircle size={20} weight="fill" className="m-accent" />}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="m-group">
        <button className="m-cell" onClick={go(() => s.closeVault())}>
          <span className="m-cell-icon"><SquaresFour size={21} /></span>
          <span className="m-cell-title">All vaults</span>
        </button>
        {tools.headless && (
          <button className="m-cell" onClick={go(() => void backend.headless(["sync", "--path", vault.path]).then(() => s.rescan()))}>
            <span className="m-cell-icon"><CloudArrowUp size={21} /></span>
            <span className="m-cell-title">Sync now</span>
          </button>
        )}
        <button className="m-cell" onClick={go(() => void s.openInObsidian())}>
          <span className="m-cell-icon"><ArrowSquareOut size={21} /></span>
          <span className="m-cell-title">Open in Obsidian</span>
        </button>
        <button className="m-cell" onClick={go(() => s.set({ settingsOpen: true }))}>
          <span className="m-cell-icon"><Gear size={21} /></span>
          <span className="m-cell-title">Settings and skins</span>
        </button>
      </div>
    </Sheet>
  );
}
