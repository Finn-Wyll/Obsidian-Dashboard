import {
  Bug,
  CheckCircle,
  ClipboardText,
  Fire,
  Info,
  Lightning,
  ListBullets,
  PencilSimpleLine,
  Question,
  Quotes,
  SealCheck,
  Warning,
  XCircle,
  type Icon,
} from "@phosphor-icons/react";

export type CalloutDef = { type: string; label: string; icon: Icon };

/** Obsidian's built-in callout types, in the order we offer them. */
export const CALLOUTS: CalloutDef[] = [
  { type: "note", label: "Note", icon: PencilSimpleLine },
  { type: "info", label: "Info", icon: Info },
  { type: "tip", label: "Tip", icon: Fire },
  { type: "success", label: "Success", icon: SealCheck },
  { type: "question", label: "Question", icon: Question },
  { type: "warning", label: "Warning", icon: Warning },
  { type: "danger", label: "Danger", icon: Lightning },
  { type: "failure", label: "Failure", icon: XCircle },
  { type: "bug", label: "Bug", icon: Bug },
  { type: "example", label: "Example", icon: ListBullets },
  { type: "quote", label: "Quote", icon: Quotes },
  { type: "abstract", label: "Summary", icon: ClipboardText },
  { type: "todo", label: "To-do", icon: CheckCircle },
];

export function calloutDef(type: string): CalloutDef {
  return CALLOUTS.find((c) => c.type === type) ?? CALLOUTS[0];
}
