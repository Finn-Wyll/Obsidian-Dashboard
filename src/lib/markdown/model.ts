// A small, editor-agnostic document model. It is shaped to match BlockNote's
// PartialBlock format so the editor can load it directly, but it lives here so
// the Markdown conversion can be unit-tested without a DOM.

export type Styles = {
  bold?: true;
  italic?: true;
  strike?: true;
  code?: true;
  underline?: true;
  /** Obsidian highlight (==text==). Stored as a background colour in the editor. */
  backgroundColor?: string;
  textColor?: string;
};

export type TextNode = { type: "text"; text: string; styles: Styles };
export type LinkNode = { type: "link"; href: string; content: TextNode[] };
export type WikiLinkNode = {
  type: "wikilink";
  props: { target: string; alias: string };
};
/** Inline Markdown we do not model (inline HTML, inline images). Kept verbatim. */
export type RawInlineNode = { type: "rawInline"; props: { md: string } };

export type Inline = TextNode | LinkNode | WikiLinkNode | RawInlineNode;

export type TableContent = {
  type: "tableContent";
  columnWidths?: (number | undefined)[];
  headerRows?: number;
  rows: { cells: Inline[][] }[];
};

export type Block = {
  type: string;
  props?: Record<string, string | number | boolean>;
  content?: Inline[] | TableContent | string;
  children?: Block[];
};

export type CalloutFold = "" | "+" | "-";

/** Obsidian's built-in callout types, with their aliases folded to a canonical name. */
export const CALLOUT_ALIASES: Record<string, string> = {
  note: "note",
  abstract: "abstract",
  summary: "abstract",
  tldr: "abstract",
  info: "info",
  todo: "todo",
  tip: "tip",
  hint: "tip",
  important: "tip",
  success: "success",
  check: "success",
  done: "success",
  question: "question",
  help: "question",
  faq: "question",
  warning: "warning",
  caution: "warning",
  attention: "warning",
  failure: "failure",
  fail: "failure",
  missing: "failure",
  danger: "danger",
  error: "danger",
  bug: "bug",
  example: "example",
  quote: "quote",
  cite: "quote",
};
