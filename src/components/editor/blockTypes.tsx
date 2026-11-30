import {
  CheckSquare,
  Code,
  Lightbulb,
  ListBullets,
  ListNumbers,
  Quotes,
  TextAa,
  TextHOne,
  TextHThree,
  TextHTwo,
} from "@phosphor-icons/react";
import type { JSX } from "react";
import type { Editor } from "./schema";

export type TurnInto = { id: string; label: string; type: string; props?: Record<string, unknown>; icon: JSX.Element };

export const TURN_INTO: TurnInto[] = [
  { id: "text", label: "Text", type: "paragraph", icon: <TextAa size={18} /> },
  { id: "h1", label: "Heading 1", type: "heading", props: { level: 1 }, icon: <TextHOne size={18} /> },
  { id: "h2", label: "Heading 2", type: "heading", props: { level: 2 }, icon: <TextHTwo size={18} /> },
  { id: "h3", label: "Heading 3", type: "heading", props: { level: 3 }, icon: <TextHThree size={18} /> },
  { id: "bullet", label: "Bulleted list", type: "bulletListItem", icon: <ListBullets size={18} /> },
  { id: "number", label: "Numbered list", type: "numberedListItem", icon: <ListNumbers size={18} /> },
  { id: "todo", label: "To-do list", type: "checkListItem", icon: <CheckSquare size={18} /> },
  { id: "quote", label: "Quote", type: "quote", icon: <Quotes size={18} /> },
  {
    id: "callout",
    label: "Callout",
    type: "callout",
    props: { calloutType: "note", rawType: "note", fold: "", titled: false },
    icon: <Lightbulb size={18} />,
  },
  { id: "code", label: "Code", type: "codeBlock", icon: <Code size={18} /> },
];

export function currentTurnInto(editor: Editor): string {
  const b = editor.getTextCursorPosition().block as { type: string; props: Record<string, unknown> };
  if (b.type === "heading") return `h${b.props.level}`;
  return TURN_INTO.find((t) => t.type === b.type)?.id ?? "text";
}

export function turnInto(editor: Editor, t: TurnInto, blocks = editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block]) {
  editor.transact(() => {
    for (const b of blocks) {
      const inline = Array.isArray(b.content);
      // Only blocks with inline text can become another text block.
      if (!inline && b.type !== "codeBlock") continue;
      editor.updateBlock(b, { type: t.type, props: t.props ?? {} } as never);
    }
  });
}
