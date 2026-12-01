// ⌘⇧N: a new page from a template, in two keystrokes. Type to filter, Return
// to create. With no templates yet, the ready-made ones are one click away.
import { ArrowRight, MagnifyingGlass, Stamp } from "@phosphor-icons/react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { currentFolder } from "../lib/prefs";
import { play } from "../lib/skins/registry";
import { newPageFromTemplate } from "../lib/vault/daily";
import { useVault } from "../lib/vault/store";
import { installStarter, STARTERS, templateList } from "../lib/vault/templates";
import { starterIcon } from "./TemplatesView";
import { Dialog } from "./ui/Dialog";

export const useTemplatePicker = create<{ open: boolean }>(() => ({ open: false }));
export const openTemplatePicker = () => useTemplatePicker.setState({ open: true });

type Item = { key: string; title: string; sub: string; icon: React.ReactNode; run: () => Promise<unknown> };

export function TemplatePicker() {
  const close = () => useTemplatePicker.setState({ open: false });
  const files = useVault((s) => s.files);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const s = useVault.getState();
  const folder = currentFolder(s.view.kind === "note" ? s.view.path : undefined);

  const items = useMemo<Item[]>(() => {
    const query = q.trim().toLowerCase();
    const mine = templateList();
    const have = new Set(mine.map((t) => t.name.toLowerCase()));
    const own: Item[] = mine.map((t) => {
      const starter = STARTERS.find((x) => x.name.toLowerCase() === t.name.toLowerCase());
      const I = starter ? starterIcon(starter.icon) : null;
      return {
        key: t.path,
        title: t.name,
        sub: t.sections.slice(0, 3).join(", ") || "Template",
        icon: I ? <I size={18} weight="duotone" /> : <Stamp size={18} />,
        run: () => newPageFromTemplate(t.path, folder, t.name === "Daily note" ? "Untitled" : `New ${t.name.toLowerCase()}`),
      };
    });
    // Ready-made ones you haven't added yet: picking one adds it, then uses it.
    const extra: Item[] = STARTERS.filter((x) => !have.has(x.name.toLowerCase())).map((x) => {
      const I = starterIcon(x.icon);
      return {
        key: `starter:${x.id}`,
        title: x.name,
        sub: "Ready-made · adds it to your templates",
        icon: <I size={18} weight="duotone" />,
        run: async () => newPageFromTemplate(await installStarter(x.id), folder, `New ${x.name.toLowerCase()}`),
      };
    });
    const match = (i: Item) => !query || i.title.toLowerCase().includes(query);
    return [...own.filter(match), ...extra.filter(match)];
  }, [q, files]); // eslint-disable-line react-hooks/exhaustive-deps
  const ownCount = items.filter((i) => !i.key.startsWith("starter:")).length;

  useLayoutEffect(() => setSel(0), [q]);
  useLayoutEffect(() => {
    if (listRef.current) void play("listIn", [...listRef.current.querySelectorAll<HTMLElement>(".menu-item")].slice(0, 10));
  }, []);
  useLayoutEffect(() => {
    listRef.current?.querySelector('[data-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const choose = (i: Item | undefined) => {
    if (!i) return;
    close();
    void i.run().catch((e) => s.toast({ message: String(e), tone: "error" }));
  };

  return (
    <Dialog onClose={close} label="New page from template">
      <div className="palette-input">
        <MagnifyingGlass size={18} />
        <input
          autoFocus
          placeholder="New page from template…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") (e.preventDefault(), setSel((i) => Math.min(items.length - 1, i + 1)));
            if (e.key === "ArrowUp") (e.preventDefault(), setSel((i) => Math.max(0, i - 1)));
            if (e.key === "Enter") (e.preventDefault(), choose(items[sel]));
          }}
          aria-label="Find a template"
        />
      </div>
      <div className="palette-results" ref={listRef} role="listbox">
        {items.map((it, i) => (
          <div key={it.key}>
            {i === 0 && ownCount > 0 && <div className="menu-group-label">Your templates</div>}
            {i === ownCount && <div className="menu-group-label">Ready-made</div>}
            <button className="menu-item" data-selected={i === sel} onMouseMove={() => setSel(i)} onClick={() => choose(it)} role="option" aria-selected={i === sel}>
              <span className="icon">{it.icon}</span>
              <span className="title">{it.title}</span>
              <span className="sub">{it.sub}</span>
            </button>
          </div>
        ))}
        {items.length === 0 && <div className="menu-empty">No templates match.</div>}
      </div>
      <button
        className="tpl-picker-manage"
        onClick={() => {
          close();
          s.navigate({ kind: "templates" });
        }}
      >
        Manage templates <ArrowRight size={14} weight="bold" />
      </button>
    </Dialog>
  );
}
