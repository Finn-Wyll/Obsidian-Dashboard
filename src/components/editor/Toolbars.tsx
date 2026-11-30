import { SideMenuExtension } from "@blocknote/core/extensions";
import {
  AddBlockButton,
  DragHandleButton,
  SideMenu,
  useActiveStyles,
  useBlockNoteEditor,
  useComponentsContext,
  useExtensionState,
} from "@blocknote/react";
import {
  CaretDown,
  CodeSimple,
  Copy,
  Highlighter,
  LinkSimple,
  TextB,
  TextItalic,
  TextStrikethrough,
  Trash,
  ArrowsClockwise,
} from "@phosphor-icons/react";
import { useState } from "react";
import { Popover } from "../ui/Popover";
import { currentTurnInto, TURN_INTO, turnInto } from "./blockTypes";
import type { Editor } from "./schema";

/** Selection toolbar. Only formatting Markdown can store. */
export function FormatBar() {
  const editor = useBlockNoteEditor() as unknown as Editor;
  const styles = useActiveStyles(editor as never) as Record<string, unknown>;
  const [turnMenu, setTurnMenu] = useState<HTMLElement | null>(null);
  const [linkMenu, setLinkMenu] = useState<HTMLElement | null>(null);
  const [url, setUrl] = useState("");
  const current = TURN_INTO.find((t) => t.id === currentTurnInto(editor)) ?? TURN_INTO[0];

  const btn = (label: string, active: boolean, onClick: () => void, icon: React.ReactNode) => (
    <button
      className="fmt-btn"
      aria-pressed={active}
      title={label}
      aria-label={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {icon}
    </button>
  );

  return (
    <div className="format-bar" onMouseDown={(e) => e.preventDefault()}>
      <button className="fmt-btn wide" onClick={(e) => setTurnMenu(e.currentTarget)} title="Turn into">
        {current.label} <CaretDown size={11} weight="bold" />
      </button>
      <span className="fmt-sep" />
      {btn("Bold (⌘B)", !!styles.bold, () => editor.toggleStyles({ bold: true } as never), <TextB size={16} weight="bold" />)}
      {btn("Italic (⌘I)", !!styles.italic, () => editor.toggleStyles({ italic: true } as never), <TextItalic size={16} />)}
      {btn("Strikethrough (⌘⇧X)", !!styles.strike, () => editor.toggleStyles({ strike: true } as never), <TextStrikethrough size={16} />)}
      {btn("Code (⌘E)", !!styles.code, () => editor.toggleStyles({ code: true } as never), <CodeSimple size={16} />)}
      {btn(
        "Highlight",
        !!styles.backgroundColor,
        () => editor.toggleStyles({ backgroundColor: "yellow" } as never),
        <Highlighter size={16} />,
      )}
      <span className="fmt-sep" />
      <button
        className="fmt-btn wide"
        title="Add link (⌘K in text)"
        onClick={(e) => {
          setUrl(editor.getSelectedLinkUrl() ?? "");
          setLinkMenu(e.currentTarget);
        }}
      >
        <LinkSimple size={16} /> Link
      </button>

      {turnMenu && (
        <Popover anchor={turnMenu} onClose={() => setTurnMenu(null)}>
          <div className="menu" style={{ width: 220 }}>
            <div className="menu-group-label">Turn into</div>
            {TURN_INTO.map((t) => (
              <button
                key={t.id}
                className="menu-item"
                data-selected={t.id === current.id}
                onClick={() => {
                  turnInto(editor, t);
                  setTurnMenu(null);
                }}
              >
                <span className="icon">{t.icon}</span>
                <span className="title">{t.label}</span>
              </button>
            ))}
          </div>
        </Popover>
      )}
      {linkMenu && (
        <Popover anchor={linkMenu} onClose={() => setLinkMenu(null)}>
          <form
            className="menu link-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (url.trim()) editor.createLink(/^[a-z]+:/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);
              setLinkMenu(null);
              editor.focus();
            }}
          >
            <input autoFocus placeholder="Paste a web address" value={url} onChange={(e) => setUrl(e.target.value)} />
            <button className="primary-btn" type="submit">
              Add
            </button>
          </form>
        </Popover>
      )}
    </div>
  );
}

/** The ⋮⋮ menu: Notion's block actions, minus colours Markdown can't store. */
function BlockMenu() {
  const Components = useComponentsContext()!;
  const editor = useBlockNoteEditor() as unknown as Editor;
  const block = useExtensionState(SideMenuExtension, { editor: editor as never, selector: (s) => s?.block }) as
    | { id: string; type: string; content: unknown }
    | undefined;
  if (!block) return null;
  const targets = () => {
    const sel = editor.getSelection()?.blocks;
    return sel && sel.some((b) => b.id === block.id) ? sel : [editor.getBlock(block.id)!];
  };
  const Item = Components.Generic.Menu.Item;
  return (
    <>
      <Item className="bn-menu-item" icon={<Trash size={16} />} onClick={() => editor.removeBlocks(targets())}>
        Delete
      </Item>
      <Item
        className="bn-menu-item"
        icon={<Copy size={16} />}
        onClick={() => {
          const list = targets();
          const copy = (b: (typeof list)[number]): unknown => ({
            type: b.type,
            props: b.props,
            content: b.content,
            children: b.children.map(copy),
          });
          editor.insertBlocks(list.map(copy) as never, list[list.length - 1], "after");
        }}
      >
        Duplicate
      </Item>
      {Array.isArray(block.content) && (
        <>
          <Components.Generic.Menu.Divider className="bn-menu-divider" />
          <Components.Generic.Menu.Label className="bn-menu-label">
            <ArrowsClockwise size={12} /> Turn into
          </Components.Generic.Menu.Label>
          {TURN_INTO.slice(0, 9).map((t) => (
            <Item key={t.id} className="bn-menu-item" icon={t.icon} onClick={() => turnInto(editor, t, targets())}>
              {t.label}
            </Item>
          ))}
        </>
      )}
    </>
  );
}

function BlockMenuShell() {
  const Components = useComponentsContext()!;
  return (
    <Components.Generic.Menu.Dropdown className="bn-menu-dropdown bn-drag-handle-menu">
      <BlockMenu />
    </Components.Generic.Menu.Dropdown>
  );
}

export function NotionSideMenu() {
  return (
    <SideMenu dragHandleMenu={BlockMenuShell}>
      <AddBlockButton />
      <DragHandleButton dragHandleMenu={BlockMenuShell} />
    </SideMenu>
  );
}
