import { SuggestionMenu } from "@blocknote/core/extensions";
import {
  ArrowArcLeft,
  CaretDown,
  CheckSquare,
  Highlighter,
  LinkSimple,
  ListBullets,
  Plus,
  TextAa,
  TextB,
  TextIndent,
  TextItalic,
  TextOutdent,
  TextStrikethrough,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Editor } from "../components/editor/schema";
import { TURN_INTO, turnInto } from "../components/editor/blockTypes";
import { filterSlashItems, getSlashItems } from "../components/editor/slashItems";
import { Sheet } from "./Sheet";

/**
 * Sits on top of the iOS keyboard while you write, like Notion's mobile
 * toolbar: add blocks, turn a block into another, link pages, indent, undo.
 * With text selected it switches to formatting. Positioned with the
 * VisualViewport API so it rides the keyboard instead of hiding behind it.
 */
export function KeyboardToolbar({ editor }: { editor: Editor | null }) {
  const [visible, setVisible] = useState(false);
  const [offset, setOffset] = useState(0);
  const [selection, setSelection] = useState(false);
  const [sheet, setSheet] = useState<null | "blocks" | "turn">(null);

  useEffect(() => {
    const onFocus = () => {
      const a = document.activeElement as HTMLElement | null;
      setVisible(!!a?.closest(".bn-editor"));
    };
    const onSel = () => {
      const s = window.getSelection();
      setSelection(!!s && !s.isCollapsed && !!(s.anchorNode as HTMLElement | null)?.parentElement?.closest(".bn-editor"));
    };
    const onBlur = () => setTimeout(onFocus, 0);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    document.addEventListener("selectionchange", onSel);
    const vv = window.visualViewport;
    let raf = 0;
    // In the iPhone app, iOS tells the page exactly how much the keyboard covers;
    // that beats inferring it from the visual viewport, which can lag or be wrong.
    let native = false;
    const onNative = (e: Event) => {
      native = true;
      setOffset((e as CustomEvent<{ height: number }>).detail.height);
    };
    window.addEventListener("inkwell-keyboard", onNative);
    const place = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!vv || native) return;
        // Distance from the layout viewport's bottom to the visual viewport's bottom = keyboard height.
        setOffset(Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)));
      });
    };
    vv?.addEventListener("resize", place);
    vv?.addEventListener("scroll", place);
    place();
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
      document.removeEventListener("selectionchange", onSel);
      vv?.removeEventListener("resize", place);
      vv?.removeEventListener("scroll", place);
      window.removeEventListener("inkwell-keyboard", onNative);
      cancelAnimationFrame(raf);
    };
  }, []);

  const items = useMemo(() => (editor ? filterSlashItems(getSlashItems(editor), "").filter((i) => i.group !== "Suggested") : []), [editor]);

  if (!editor) return null;
  const run = (fn: () => void) => () => {
    editor.focus();
    fn();
  };

  const btn = (label: string, icon: ReactNode, onClick: () => void, pressed?: boolean) => (
    <button
      className="m-kb-btn"
      aria-label={label}
      aria-pressed={pressed}
      onPointerDown={(e) => e.preventDefault() /* keep the keyboard up */}
      onClick={onClick}
    >
      {icon}
    </button>
  );

  return (
    <>
      {visible && !sheet && (
        <div className="m-kb" style={{ bottom: offset }} role="toolbar" aria-label="Writing tools">
          <div className="m-kb-scroll">
            {selection ? (
              <>
                {btn("Bold", <TextB size={20} weight="bold" />, run(() => editor.toggleStyles({ bold: true } as never)))}
                {btn("Italic", <TextItalic size={20} />, run(() => editor.toggleStyles({ italic: true } as never)))}
                {btn("Strikethrough", <TextStrikethrough size={20} />, run(() => editor.toggleStyles({ strike: true } as never)))}
                {btn("Highlight", <Highlighter size={20} />, run(() => editor.toggleStyles({ backgroundColor: "yellow" } as never)))}
                {btn("Turn into", <TextAa size={20} />, () => setSheet("turn"))}
              </>
            ) : (
              <>
                {btn("Add block", <Plus size={21} weight="bold" />, () => setSheet("blocks"))}
                {btn("Turn into", <TextAa size={20} />, () => setSheet("turn"))}
                {btn("To-do", <CheckSquare size={20} />, run(() => turnInto(editor, TURN_INTO.find((t) => t.id === "todo")!)))}
                {btn("Bulleted list", <ListBullets size={20} />, run(() => turnInto(editor, TURN_INTO.find((t) => t.id === "bullet")!)))}
                {btn(
                  "Link to page",
                  <LinkSimple size={20} />,
                  run(() => {
                    editor.insertInlineContent("[[");
                    editor.getExtension(SuggestionMenu)?.openSuggestionMenu("[[", { deleteTriggerCharacter: true, ignoreQueryLength: true });
                  }),
                )}
                {btn("Indent", <TextIndent size={20} />, run(() => editor.canNestBlock() && editor.nestBlock()))}
                {btn("Outdent", <TextOutdent size={20} />, run(() => editor.canUnnestBlock() && editor.unnestBlock()))}
                {btn("Undo", <ArrowArcLeft size={20} />, run(() => editor.undo()))}
              </>
            )}
          </div>
          {btn("Hide keyboard", <CaretDown size={20} weight="bold" />, () => (document.activeElement as HTMLElement | null)?.blur())}
        </div>
      )}

      {sheet === "blocks" && (
        <Sheet title="Add a block" onClose={() => setSheet(null)} initial="medium">
          <div className="m-group m-block-list">
            {items.map((item, i) => (
              <div key={item.id}>
                {(i === 0 || items[i - 1].group !== item.group) && <div className="m-group-label">{item.group}</div>}
                <button
                  className="m-cell"
                  onClick={() => {
                    setSheet(null);
                    editor.focus();
                    // Let the sheet start closing so the caret is back in the page.
                    requestAnimationFrame(() => item.onItemClick());
                  }}
                >
                  <span className="m-cell-icon">{item.icon}</span>
                  <span className="m-cell-title">{item.title}</span>
                  {item.hint && <span className="m-cell-hint">{item.hint}</span>}
                </button>
              </div>
            ))}
          </div>
        </Sheet>
      )}
      {sheet === "turn" && (
        <Sheet title="Turn into" onClose={() => setSheet(null)} detents={["medium"]}>
          <div className="m-group">
            {TURN_INTO.map((t) => (
              <button
                key={t.id}
                className="m-cell"
                onClick={() => {
                  setSheet(null);
                  editor.focus();
                  turnInto(editor, t);
                }}
              >
                <span className="m-cell-icon">{t.icon}</span>
                <span className="m-cell-title">{t.label}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
