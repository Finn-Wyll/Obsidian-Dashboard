// Obsidian Markdown -> editor blocks.
import MarkdownIt from "markdown-it";
import type { Token } from "markdown-it";
import { obsidianPlugin } from "./obsidianSyntax";
import { CALLOUT_ALIASES, type Block, type Inline, type Styles, type TextNode } from "./model";

type Meta = { target: string; alias: string; kind: string };
const meta = (t: Token) => (t.meta ?? {}) as Meta;

const md = new MarkdownIt({ html: true, breaks: true, linkify: false, typographer: false });
md.use(obsidianPlugin);
// Reference definitions ([x]: url) would silently swallow lines such as
// footnote definitions. Keeping them as text is lossless.
md.disable("reference");

// ---------------------------------------------------------------------------
// Token stream -> tree

type TNode = {
  token: Token;
  children: TNode[];
};

function toTree(tokens: Token[]): TNode[] {
  const root: TNode[] = [];
  const stack: TNode[] = [];
  for (const token of tokens) {
    const parentList = stack.length ? stack[stack.length - 1].children : root;
    if (token.nesting === 1) {
      const node: TNode = { token, children: [] };
      parentList.push(node);
      stack.push(node);
    } else if (token.nesting === -1) {
      stack.pop();
    } else {
      parentList.push({ token, children: [] });
    }
  }
  return root;
}

// ---------------------------------------------------------------------------
// Inline conversion

function pushText(out: Inline[], text: string, styles: Styles) {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.type === "text" && sameStyles(last.styles, styles)) {
    last.text += text;
  } else {
    out.push({ type: "text", text, styles: { ...styles } });
  }
}

function sameStyles(a: Styles, b: Styles) {
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k]);
}

export function inlineFromTokens(tokens: Token[]): Inline[] {
  const out: Inline[] = [];
  let styles: Styles = {};
  let link: { href: string; content: TextNode[] } | null = null;
  const target = () => (link ? (link.content as Inline[]) : out);

  for (const t of tokens) {
    switch (t.type) {
      case "text":
        pushText(target(), t.content, styles);
        break;
      case "softbreak":
      case "hardbreak":
        pushText(target(), "\n", styles);
        break;
      case "strong_open":
        styles = { ...styles, bold: true };
        break;
      case "strong_close":
        styles = { ...styles, bold: undefined };
        break;
      case "em_open":
        styles = { ...styles, italic: true };
        break;
      case "em_close":
        styles = { ...styles, italic: undefined };
        break;
      case "s_open":
        styles = { ...styles, strike: true };
        break;
      case "s_close":
        styles = { ...styles, strike: undefined };
        break;
      case "mark_open":
        styles = { ...styles, backgroundColor: "yellow" };
        break;
      case "mark_close":
        styles = { ...styles, backgroundColor: undefined };
        break;
      case "code_inline":
        pushText(target(), t.content, { ...styles, code: true });
        break;
      case "link_open":
        link = { href: String(t.attrGet("href") ?? ""), content: [] };
        break;
      case "link_close":
        if (link) {
          out.push({ type: "link", href: link.href, content: link.content });
          link = null;
        }
        break;
      case "wikilink":
        out.push({ type: "wikilink", props: { target: meta(t).target, alias: meta(t).alias } });
        break;
      case "obsidian_embed":
        out.push({ type: "rawInline", props: { md: t.markup } });
        break;
      case "image": {
        const src = String(t.attrGet("src") ?? "");
        const alt = t.content ?? "";
        const title = t.attrGet("title");
        out.push({
          type: "rawInline",
          props: { md: `![${alt}](${src}${title ? ` "${title}"` : ""})` },
        });
        break;
      }
      case "html_inline":
        out.push({ type: "rawInline", props: { md: t.content } });
        break;
      default:
        if (t.content) pushText(target(), t.content, styles);
    }
  }
  // Drop undefined keys so styles compare and serialise cleanly.
  for (const node of out) {
    if (node.type === "text") clean(node.styles);
    if (node.type === "link") node.content.forEach((c) => clean(c.styles));
  }
  return out;
}

function clean(s: Styles) {
  for (const k of Object.keys(s) as (keyof Styles)[]) if (s[k] === undefined) delete s[k];
}

// ---------------------------------------------------------------------------
// Block conversion

function inlineOf(node: TNode | undefined): Inline[] {
  const inline = node?.children.find((c) => c.token.type === "inline") ?? node;
  return inline ? inlineFromTokens(inline.token.children ?? []) : [];
}

/** A paragraph that is only an embed or image becomes an embed block. */
function paragraphToBlock(node: TNode): Block {
  const inline = node.children.find((c) => c.token.type === "inline");
  const kids = (inline?.token.children ?? []).filter((t) => !(t.type === "text" && !t.content.trim()));
  if (kids.length === 1 && kids[0].type === "obsidian_embed") {
    return {
      type: "embed",
      props: { target: meta(kids[0]).target, alias: meta(kids[0]).alias, syntax: "wiki" },
    };
  }
  if (kids.length === 1 && kids[0].type === "image") {
    return {
      type: "embed",
      props: {
        target: String(kids[0].attrGet("src") ?? ""),
        alias: kids[0].content ?? "",
        syntax: "markdown",
      },
    };
  }
  return { type: "paragraph", content: inlineOf(node) };
}

function listItems(listNode: TNode, kind: "bullet" | "ordered"): Block[] {
  const blocks: Block[] = [];
  let first = true;
  const start = Number(listNode.token.attrGet("start") ?? 1);
  for (const item of listNode.children) {
    if (item.token.type !== "list_item_open") continue;
    const [head, ...rest] = item.children;
    let content: Inline[] = [];
    let children: Block[] = [];
    if (head && head.token.type === "paragraph_open") {
      content = inlineOf(head);
      children = convert(rest);
    } else {
      children = convert(item.children);
    }
    let block: Block;
    const task = kind === "bullet" ? taskPrefix(content) : null;
    if (task) {
      block = { type: "checkListItem", props: { checked: task.checked }, content: task.content };
    } else if (kind === "ordered") {
      block = { type: "numberedListItem", content };
      if (first && start !== 1) block.props = { start };
    } else {
      block = { type: "bulletListItem", content };
    }
    if (children.length) block.children = children;
    blocks.push(block);
    first = false;
  }
  return blocks;
}

function taskPrefix(content: Inline[]): { checked: boolean; content: Inline[] } | null {
  const first = content[0];
  if (!first || first.type !== "text") return null;
  const m = first.text.match(/^\[([ xX])\](?: |$)/);
  if (!m) return null;
  const rest = first.text.slice(m[0].length);
  const next = rest ? [{ ...first, text: rest }, ...content.slice(1)] : content.slice(1);
  return { checked: m[1] !== " ", content: next };
}

const CALLOUT_RE = /^\[!([\w-]+)\]([+-]?)[ \t]*/;

function blockquoteToBlock(node: TNode): Block {
  const [head, ...rest] = node.children;
  // Detect a callout: first line of the first paragraph is [!type]fold title.
  if (head && head.token.type === "paragraph_open") {
    const inline = head.children.find((c) => c.token.type === "inline");
    const tokens = inline?.token.children ?? [];
    const firstText = tokens[0];
    const m = firstText?.type === "text" ? firstText.content.match(CALLOUT_RE) : null;
    if (m && firstText) {
      const rawType = m[1].toLowerCase();
      const breakAt = tokens.findIndex((t) => t.type === "softbreak" || t.type === "hardbreak");
      const titleTokens = breakAt < 0 ? tokens : tokens.slice(0, breakAt);
      const bodyTokens = breakAt < 0 ? [] : tokens.slice(breakAt + 1);
      const titleFirst = Object.assign(Object.create(Object.getPrototypeOf(firstText)), firstText, {
        content: firstText.content.slice(m[0].length),
      });
      const title = inlineFromTokens([titleFirst, ...titleTokens.slice(1)]);
      const body: Block[] = [];
      if (bodyTokens.length) body.push({ type: "paragraph", content: inlineFromTokens(bodyTokens) });
      body.push(...convert(rest));
      const props = {
        calloutType: CALLOUT_ALIASES[rawType] ?? rawType,
        rawType,
        fold: m[2],
        titled: title.length > 0,
      };
      // Untitled callouts: the first body paragraph sits next to the icon
      // (the Notion look). Titled ones show the title as a header line.
      if (!props.titled && body[0]?.type === "paragraph") {
        const [firstBody, ...more] = body;
        return { type: "callout", props, content: firstBody.content, children: more.length ? more : undefined };
      }
      return { type: "callout", props, content: title, children: body.length ? body : undefined };
    }
  }
  const inner = convert(node.children);
  if (inner[0]?.type === "paragraph") {
    const [first, ...more] = inner;
    return { type: "quote", content: first.content, children: more.length ? more : undefined };
  }
  return { type: "quote", content: [], children: inner };
}

function tableToBlock(node: TNode): Block {
  const rows: { cells: Inline[][] }[] = [];
  let headerRows = 0;
  const walk = (n: TNode, inHead: boolean) => {
    for (const c of n.children) {
      if (c.token.type === "thead_open") walk(c, true);
      else if (c.token.type === "tbody_open") walk(c, false);
      else if (c.token.type === "tr_open") {
        rows.push({
          cells: c.children
            .filter((cell) => cell.token.type === "th_open" || cell.token.type === "td_open")
            .map((cell) => inlineFromTokens(cell.children[0]?.token.children ?? [])),
        });
        if (inHead) headerRows++;
      }
    }
  };
  walk(node, false);
  return { type: "table", content: { type: "tableContent", headerRows: headerRows || undefined, rows } };
}

function convert(nodes: TNode[]): Block[] {
  const out: Block[] = [];
  for (const node of nodes) {
    const t = node.token;
    switch (t.type) {
      case "paragraph_open":
        out.push(paragraphToBlock(node));
        break;
      case "heading_open":
        out.push({ type: "heading", props: { level: Number(t.tag.slice(1)) }, content: inlineOf(node) });
        break;
      case "bullet_list_open":
        out.push(...listItems(node, "bullet"));
        break;
      case "ordered_list_open":
        out.push(...listItems(node, "ordered"));
        break;
      case "blockquote_open":
        out.push(blockquoteToBlock(node));
        break;
      case "fence":
      case "code_block":
        out.push({
          type: "codeBlock",
          props: { language: (t.info || "").trim() },
          content: t.content.replace(/\n$/, ""),
        });
        break;
      case "hr":
        out.push({ type: "divider" });
        break;
      case "table_open":
        out.push(tableToBlock(node));
        break;
      case "html_block":
        out.push({ type: "rawMarkdown", props: { kind: "html" }, content: t.content.replace(/\n+$/, "") });
        break;
      case "obsidian_raw":
        out.push({ type: "rawMarkdown", props: { kind: meta(t).kind }, content: t.content });
        break;
      default:
        break;
    }
  }
  return out;
}

export function markdownToBlocks(body: string): Block[] {
  const tokens = md.parse(body, {});
  return convert(toTree(tokens));
}
