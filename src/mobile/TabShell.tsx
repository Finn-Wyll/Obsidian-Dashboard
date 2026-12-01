// The iPhone app's frame: four tabs, each a navigation stack kept alive in an
// <Activity> boundary (hidden tabs keep their place and scroll position but
// don't re-render while you work elsewhere), and a floating glass tab bar.
import { CalendarDot, CheckCircle, MagnifyingGlass, Notebook } from "@phosphor-icons/react";
import { Activity, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useVault, type View } from "../lib/vault/store";
import { NavStack } from "./NavStack";
import { setX, springTo } from "./physics";
import { selectTab, useMobileTabs, type TabId } from "./tabs";
import { useDueCount } from "../components/TasksView";
import { prefersReducedMotion } from "../lib/skins/registry";

const TABS: { id: Exclude<TabId, "search">; label: string; Icon: typeof CalendarDot }[] = [
  { id: "today", label: "Today", Icon: CalendarDot },
  { id: "pages", label: "Pages", Icon: Notebook },
  { id: "tasks", label: "Tasks", Icon: CheckCircle },
];
const ORDER: TabId[] = ["today", "pages", "tasks", "search"];

function TabBar({ hidden }: { hidden: boolean }) {
  const tab = useMobileTabs((t) => t.tab);
  const due = useDueCount();
  const bar = useRef<HTMLElement>(null);
  const lens = useRef<HTMLSpanElement>(null);
  const first = useRef(true);

  // The selection lens slides to the chosen tab with a little give, like glass settling.
  useLayoutEffect(() => {
    const item = bar.current?.querySelector<HTMLElement>(`.m-tab[data-id="${tab}"]`);
    const l = lens.current;
    if (!l) return;
    if (!item) {
      l.style.opacity = "0";
      return;
    }
    l.style.opacity = "1";
    l.style.width = `${item.offsetWidth}px`;
    if (first.current || prefersReducedMotion()) setX(l, item.offsetLeft);
    else springTo(l, "translateX", item.offsetLeft, { response: 0.34, damping: 0.78 });
    first.current = false;
  }, [tab]);

  // Tucks away while you read or write a page, and comes back on the way out.
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    springTo(el, "translateY", hidden ? 130 : 0, { response: 0.4 });
  }, [hidden]);

  return (
    <nav className="m-tabbar" ref={bar} aria-label="Sections" data-hidden={hidden}>
      <div className="m-tabbar-pill m-glass" role="tablist">
        <span className="m-tab-lens" ref={lens} aria-hidden />
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} role="tab" className="m-tab" data-id={id} aria-selected={tab === id} onClick={() => selectTab(id)}>
            <span className="m-tab-icon">
              <Icon size={25} weight={tab === id ? "fill" : "regular"} />
              {id === "tasks" && due > 0 && <span className="m-tab-badge">{due > 99 ? "99+" : due}</span>}
            </span>
            <span className="m-tab-label">{label}</span>
          </button>
        ))}
      </div>
      <button
        className="m-tabbar-search m-glass"
        role="tab"
        aria-selected={tab === "search"}
        aria-label="Search"
        onClick={() => selectTab("search")}
      >
        <MagnifyingGlass size={24} weight={tab === "search" ? "bold" : "regular"} />
      </button>
    </nav>
  );
}

export function TabShell({ render }: { render: (view: View, backLabel: string | null) => ReactNode }) {
  const tab = useMobileTabs((t) => t.tab);
  const stacks = useMobileTabs((t) => t.stacks);
  const history = useVault((s) => s.history);
  const index = useVault((s) => s.historyIndex);
  const top = history[index];
  // Pages and the graph get the whole screen; lists keep the tab bar.
  const hideBar = top?.kind === "note" || top?.kind === "graph";

  useEffect(() => {
    document.documentElement.dataset.mTab = tab;
  }, [tab]);

  return (
    <div className="m-shell">
      {ORDER.map((t) => {
        const live = t === tab;
        const saved = stacks[t];
        // Tabs never opened yet aren't built until they're needed.
        if (!live && !saved) return null;
        return (
          <Activity key={t} mode={live ? "visible" : "hidden"}>
            <div className="m-tabview" data-tab={t}>
              <NavStack render={render} history={live ? history : saved!.history} index={live ? index : saved!.historyIndex} />
            </div>
          </Activity>
        );
      })}
      <TabBar hidden={hideBar} />
    </div>
  );
}
