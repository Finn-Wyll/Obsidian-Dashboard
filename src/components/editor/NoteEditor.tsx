import { usePrefs } from "../../lib/prefs";
import "@blocknote/mantine/style.css";
import { en } from "@blocknote/core/locales";
import { SuggestionMenu } from "@blocknote/core/extensions";
import { BlockNoteView } from "@blocknote/mantine";
import { FormattingToolbarController, SideMenuController, SuggestionMenuController, useCreateBlockNote } from "@blocknote/react";
import { useEffect, useMemo, useRef } from "react";
import type { Block } from "../../lib/markdown/model";
import { serializeBody } from "../../lib/markdown/note";
import { linkTarget, useVault } from "../../lib/vault/store";
import { useEffectiveScheme } from "../../lib/skins/registry";
import { LinkMenu, SlashMenu, type LinkItem } from "./Menus";
import { filterSlashItems, getSlashItems, insertFiles } from "./slashItems";
import { linkMode } from "./linkMode";
import { schema, type Editor } from "./schema";
import { FormatBar, NotionSideMenu } from "./Toolbars";

const dictionary = {
  ...en,
  placeholders: {
    ...en.placeholders,
    default: "Press / to insert blocks",
    emptyDocument: "Press / to insert blocks",
    heading: "Heading",
    bulletListItem: "List",
    numberedListItem: "List",
    checkListItem: "To-do",
  },
};

function markSuggestEmpty(query: string) {
  document.documentElement.dataset.suggestEmpty = query ? "false" : "true";
}

function scoreName(name: string, q: string) {
  const n = name.toLowerCase();
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if (n.split(/[\s\-_/]+/).some((w) => w.startsWith(q))) return 2;
  if (n.includes(q)) return 3;
  // Subsequence match: "gdn" finds "Garden".
  let i = 0;
  for (const c of n) if (c === q[i]) i++;
  return i === q.length ? 4 : -1;
}

export function NoteEditor({
  path,
  blocks,
  onChange,
  editorRef,
  mobile = false,
}: {
  path: string;
  blocks: Block[];
  /** Called with the body as Markdown whenever the document changes. */
  onChange: (getMarkdown: () => string) => void;
  editorRef?: React.MutableRefObject<Editor | null>;
  /** Phone layout: no drag handles or floating toolbar; the keyboard toolbar replaces them. */
  mobile?: boolean;
}) {
  // Mounted once per page (the parent re-keys it for outside edits).
  const initial = useMemo(() => (blocks.length ? (blocks as never) : undefined), []); // eslint-disable-line react-hooks/exhaustive-deps
  const editor = useCreateBlockNote(
    {
      schema,
      initialContent: initial,
      dictionary: dictionary as never,
      trailingBlock: true,
      tables: { headers: true, splitCells: false, cellBackgroundColor: false, cellTextColor: false },
      animations: true,
    },
    [],
  ) as unknown as Editor;
  if (editorRef) editorRef.current = editor;
  const scheme = useEffectiveScheme();
  const spellcheck = usePrefs((p) => p.spellcheck);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  useEffect(() => {
    // Cheap per keystroke: hand over a way to get the Markdown, and only build
    // it when the page actually saves (a long page takes a while to serialize).
    const get = () => serializeBody(editor.document as unknown as Block[]);
    return editor.onChange(() => changeRef.current(get));
  }, [editor]);

  const slashItems = useMemo(() => getSlashItems(editor), [editor]);

  // Notion behaviour for callouts and toggles: Enter at the end of the first
  // line continues inside the box; Enter on an empty last line steps out.
  const onKeyDownCapture = (e: React.KeyboardEvent) => {
    // Tab always stays in the page: indent or outdent when possible, never move focus away.
    if (e.key === "Tab" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (editor.getExtension(SuggestionMenu)?.shown()) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) {
        if (editor.canUnnestBlock()) editor.unnestBlock();
      } else if (editor.canNestBlock()) editor.nestBlock();
      return;
    }
    if (e.key !== "Enter" || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing) return;
    if (editor.getExtension(SuggestionMenu)?.shown()) return;
    const pm = (editor as unknown as { _tiptapEditor: { state: { selection: { empty: boolean; $from: { parentOffset: number; parent: { content: { size: number } } } } } } })._tiptapEditor.state;
    const sel = pm.selection;
    if (!sel.empty) return;
    const atEnd = sel.$from.parentOffset === sel.$from.parent.content.size;
    const block = editor.getTextCursorPosition().block as unknown as { id: string; type: string; content: unknown[]; children: { id: string }[] };
    if (block.type === "callout" && atEnd) {
      e.preventDefault();
      e.stopPropagation();
      const fresh = { type: "paragraph", content: [] } as never;
      if (block.children.length) editor.insertBlocks([fresh], block.children[0] as never, "before");
      else editor.updateBlock(block as never, { children: [fresh] } as never);
      const updated = editor.getBlock(block.id) as unknown as { children: { id: string }[] };
      editor.setTextCursorPosition(updated.children[0] as never, "start");
      return;
    }
    const parent = editor.getParentBlock(block as never) as unknown as { id: string; type: string; children: { id: string }[] } | undefined;
    const empty = block.type === "paragraph" && Array.isArray(block.content) && block.content.length === 0 && !block.children.length;
    if (parent?.type === "callout" && empty && parent.children[parent.children.length - 1]?.id === block.id) {
      e.preventDefault();
      e.stopPropagation();
      editor.removeBlocks([block as never]);
      const [added] = editor.insertBlocks([{ type: "paragraph", content: [] } as never], parent as never, "after");
      editor.setTextCursorPosition(added as never, "start");
    }
  };

  const getLinkItems = async (query: string): Promise<LinkItem[]> => {
    markSuggestEmpty(query);
    const q = query.trim().toLowerCase();
    const files = useVault.getState().files.filter((f) => f.kind === "file" && f.path !== path);
    const scored = files
      .map((f) => {
        const name = f.path.split("/").pop()!.replace(/\.(md|base)$/i, "");
        return { f, name, s: q ? scoreName(name, q) : /\.(md|base)$/i.test(f.path) ? 5 : 9 };
      })
      .filter((x) => x.s >= 0 && x.s < 9)
      .sort((a, b) => a.s - b.s || b.f.mtime - a.f.mtime)
      .slice(0, 30);
    const insert = (target: string) => {
      if (linkMode.embed) {
        linkMode.embed = false;
        const cur = editor.getTextCursorPosition().block;
        const empty = Array.isArray(cur.content) && cur.content.length === 0;
        const embed = { type: "embed", props: { target, alias: "", syntax: "wiki" } } as never;
        if (empty) editor.updateBlock(cur, embed);
        else editor.insertBlocks([embed], cur, "after");
        return;
      }
      editor.insertInlineContent([{ type: "wikilink", props: { target, alias: "" } }, " "] as never);
    };
    const items: LinkItem[] = scored.map(({ f, name }) => ({
      title: name,
      sub: f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "",
      path: f.path,
      onItemClick: () => insert(linkTarget(f.path)),
    }));
    const exact = scored.some((x) => x.name.toLowerCase() === q);
    if (query.trim() && !exact) {
      items.push({
        title: `New page “${query.trim()}”`,
        sub: "",
        path: null,
        create: query.trim(),
        onItemClick: async () => {
          const s = useVault.getState();
          const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
          const created = await s.createNote(folder, query.trim());
          insert(linkTarget(created));
        },
      });
    }
    return items;
  };

  return (
    <div
      onKeyDownCapture={onKeyDownCapture}
      spellCheck={spellcheck}
      onPasteCapture={(e) => {
        // Pasted screenshots and files become vault attachments, like in Obsidian.
        const files = [...e.clipboardData.files];
        if (!files.length || e.clipboardData.getData("text/plain")) return;
        e.preventDefault();
        e.stopPropagation();
        void insertFiles(editor, files);
      }}
      onDropCapture={(e) => {
        const files = [...e.dataTransfer.files];
        if (!files.length) return;
        e.preventDefault();
        e.stopPropagation();
        // Put the caret where the files were dropped first.
        const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(".bn-block-outer");
        const id = hit?.dataset.id;
        if (id) {
          try {
            editor.setTextCursorPosition(id, "end");
          } catch {
            /* not a text block */
          }
        }
        void insertFiles(editor, files);
      }}
    >
    <BlockNoteView
      editor={editor as never}
      theme={scheme}
      slashMenu={false}
      formattingToolbar={false}
      sideMenu={false}
      emojiPicker={false}
      filePanel={false}
      className="note-editor"
      data-skin-editor
    >
      {!mobile && <SideMenuController sideMenu={NotionSideMenu} />}
      {!mobile && <FormattingToolbarController formattingToolbar={FormatBar} />}
      <SuggestionMenuController
        triggerCharacter="/"
        getItems={async (query) => {
          markSuggestEmpty(query);
          return filterSlashItems(slashItems, query);
        }}
        suggestionMenuComponent={SlashMenu as never}
        onItemClick={(item: { onItemClick: () => void }) => item.onItemClick()}
      />
      <SuggestionMenuController
        triggerCharacter="[["
        getItems={getLinkItems}
        suggestionMenuComponent={LinkMenu as never}
        onItemClick={(item: LinkItem) => item.onItemClick()}
      />
      <SuggestionMenuController
        triggerCharacter="@"
        getItems={getLinkItems}
        suggestionMenuComponent={LinkMenu as never}
        onItemClick={(item: LinkItem) => item.onItemClick()}
      />
    </BlockNoteView>
    </div>
  );
}
