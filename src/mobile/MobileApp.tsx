import { useEffect } from "react";
import { useVault, type View } from "../lib/vault/store";
import { Toasts } from "../components/ui/Toasts";
import { Settings } from "../components/Settings";
import { NavStack } from "./NavStack";
import { BrowseScreen, GraphScreen, MoveSheet, TasksScreen, PageScreen, SearchScreen, VaultsScreen } from "./screens";

function render(view: View, backLabel: string | null) {
  switch (view.kind) {
    case "home":
      return <BrowseScreen folder="" backLabel={backLabel} />;
    case "folder":
      return <BrowseScreen folder={view.path} backLabel={backLabel} />;
    case "note":
      return <PageScreen key={view.id ?? view.path} path={view.path} backLabel={backLabel} />;
    case "graph":
      return <GraphScreen backLabel={backLabel} />;
    case "search":
      return <SearchScreen backLabel={backLabel} initial={view.q} />;
    case "tasks":
      return <TasksScreen backLabel={backLabel} />;
  }
}

/** The phone app: a navigation stack of screens plus sheets. */
export function MobileApp() {
  const vault = useVault((s) => s.vault);
  const settings = useVault((s) => s.settingsOpen);

  // iOS has no file watcher for other apps' folders: rescan when we come back
  // to the foreground, so edits made in Obsidian show up.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void useVault.getState().rescan();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  return (
    <div className="m-app">
      {vault ? <NavStack render={render} /> : <VaultsScreen />}
      {settings && <Settings />}
      <MoveSheet />
      <Toasts />
    </div>
  );
}
