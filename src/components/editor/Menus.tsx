import { SuggestionMenu } from "@blocknote/core/extensions";
import { useBlockNoteEditor, type SuggestionMenuProps } from "@blocknote/react";
import { FilePlus, FileText } from "@phosphor-icons/react";
import { Fragment, useLayoutEffect, useRef, type JSX } from "react";
import { play } from "../../lib/skins/registry";
import type { SlashItem } from "./slashItems";

function useMenuMotion(selectedIndex: number | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    void play("menuIn", ref.current);
  }, []);
  // Keep the keyboard selection visible while arrowing through a long list.
  useLayoutEffect(() => {
    // Scroll only the menu's own list, never the window behind it.
    const el = ref.current?.querySelector('[data-selected="true"]') as HTMLElement | null;
    const box = ref.current?.querySelector(".scroll") as HTMLElement | null;
    if (!el || !box) return;
    const top = el.offsetParent === box ? el.offsetTop : el.offsetTop - box.offsetTop;
    if (top < box.scrollTop + 28) box.scrollTop = Math.max(0, top - 28);
    else if (top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + el.offsetHeight - box.clientHeight + 4;
  }, [selectedIndex]);
  return ref;
}

function CloseFooter() {
  const editor = useBlockNoteEditor();
  return (
    <button
      className="menu-footer"
      style={{ width: "100%", textAlign: "left" }}
      onClick={() => editor.getExtension(SuggestionMenu)?.closeMenu()}
    >
      <span>Close menu</span>
      <kbd>esc</kbd>
    </button>
  );
}

/** Notion-style block menu: grouped, icons on the left, Markdown shortcut on the right. */
export function SlashMenu(props: SuggestionMenuProps<SlashItem>) {
  const ref = useMenuMotion(props.selectedIndex);
  let lastGroup = "";
  return (
    <div className="menu slash-menu" ref={ref} id="bn-suggestion-menu" role="listbox">
      <div className="scroll">
        {props.items.length === 0 && <div className="menu-empty">No results</div>}
        {props.items.map((item, i) => {
          const header = item.group !== lastGroup;
          const sep = header && lastGroup !== "";
          lastGroup = item.group;
          return (
            <Fragment key={item.group + item.id}>
              {sep && <div className="menu-sep" />}
              {header && <div className="menu-group-label">{item.group}</div>}
              <button
                className="menu-item"
                role="option"
                id={`bn-suggestion-menu-item-${i}`}
                aria-selected={i === props.selectedIndex}
                data-selected={i === props.selectedIndex}
                onClick={() => props.onItemClick?.(item)}
              >
                <span className="icon">{item.icon}</span>
                <span className="title">{item.title}</span>
                {item.hint && <span className="hint">{item.hint}</span>}
              </button>
            </Fragment>
          );
        })}
      </div>
      <CloseFooter />
    </div>
  );
}

export type LinkItem = {
  title: string;
  sub: string;
  path: string | null;
  create?: string;
  icon?: JSX.Element;
  onItemClick: () => void;
};

/** [[ and @ page picker. */
export function LinkMenu(props: SuggestionMenuProps<LinkItem>) {
  const ref = useMenuMotion(props.selectedIndex);
  return (
    <div className="menu slash-menu" ref={ref} id="bn-suggestion-menu" role="listbox" style={{ width: 360 }}>
      <div className="scroll">
        <div className="menu-group-label">Link to page</div>
        {props.items.length === 0 && <div className="menu-empty">No pages</div>}
        {props.items.map((item, i) => (
          <button
            key={(item.path ?? "new:") + item.create}
            className="menu-item"
            role="option"
            id={`bn-suggestion-menu-item-${i}`}
            aria-selected={i === props.selectedIndex}
            data-selected={i === props.selectedIndex}
            onClick={() => props.onItemClick?.(item)}
          >
            <span className="icon">{item.create ? <FilePlus size={19} /> : <FileText size={19} />}</span>
            <span className="title">{item.title}</span>
            {item.sub && <span className="sub">{item.sub}</span>}
          </button>
        ))}
      </div>
      <CloseFooter />
    </div>
  );
}
