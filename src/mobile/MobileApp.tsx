import { useEffect, useLayoutEffect } from "react";
import { useVault, type View } from "../lib/vault/store";
import { Toasts } from "../components/ui/Toasts";
import { Settings } from "../components/Settings";
import { BrowseScreen, GraphScreen, MoveSheet, TasksScreen, PageScreen, SearchScreen, VaultsScreen } from "./screens";
import { TabShell } from "./TabShell";
import { TodayScreen } from "./TodayScreen";
import { enablePhoneTabs, resetTabs } from "./tabs";

function render(view: View, backLabel: string | null) {
  switch (view.kind) {
    case "home":
      return <TodayScreen />;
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


/** The phone app: tabs, each a navigation stack, plus sheets. */
export function MobileApp() {
  const vault = useVault((s) => s.vault);
  const settings = useVault((s) => s.settingsOpen);

  // Phone tabs replace desktop tabs while this layout is shown; each vault opens on Today.
  useLayoutEffect(() => {
    enablePhoneTabs(true);
    if (useVault.getState().vault) resetTabs();
    const off = useVault.subscribe((s, prev) => {
      if (s.vault && s.vault !== prev.vault) resetTabs();
    });
    return () => {
      off();
      enablePhoneTabs(false);
    };
  }, []);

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
      {vault ? <TabShell render={render} /> : <VaultsScreen />}
      {settings && <Settings />}
      <MoveSheet />
      <Toasts />
    </div>
  );
}
