// Editor blocks -> Obsidian Markdown.
import type { Block, Inline, Styles, TableContent, TextNode } from "./model";

// ---------------------------------------------------------------------------
// Inline

/** Escape only what would otherwise change meaning when the text is re-parsed. */
export function escapeText(text: string, ctx: { table?: boolean } = {}): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const prev = text[i - 1] ?? " ";
    const next = text[i + 1] ?? " ";
    switch (c) {
      case "\\":
        out += /[!-/:-@[-`{-~]/.test(next) ? "\\\\" : c;
        break;
      case "*":
      case "`":
        out += "\\" + c;
        break;
      case "_":
        out += /\w/.test(prev) && /\w/.test(next) ? c : "\\_";
        break;
      case "~":
        out += next === "~" || prev === "~" ? "\\~" : c;
        break;
      case "=":
        out += next === "=" ? "\\=" : c;
        break;
      case "[":
        if (next === "[" || /^\[[^\]\n]*\]\(/.test(text.slice(i))) out += "\\[";
        else out += c;
        break;
      case "!":
        out += next === "[" ? "\\!" : c;
        break;
      case "<":
        out += /[A-Za-z/!?]/.test(next) ? "\\<" : c;
        break;
      case "|":
        out += ctx.table ? "\\|" : c;
        break;
      default:
        out += c;
    }
  }
  return out;
}

/** Characters at the start of a line that would turn it into another block. */
function escapeLineStart(line: string): string {
  return line
    .replace(/^(\s*)(#{1,6})(?=\s|$)/, "$1\\$2")
    .replace(/^(\s*)([-+])(?=\s)/, "$1\\$2")
    .replace(/^(\s*)(>)/, "$1\\$2")
    .replace(/^(\s*)(\d+)([.)])(?=\s)/, "$1$2\\$3")
    .replace(/^(\s*)(-{3,}|_{3,})\s*$/, "$1\\$2");
}

type Mark = "bold" | "italic" | "strike" | "highlight" | "underline";
const MARK_ORDER: Mark[] = ["bold", "italic", "strike", "highlight", "underline"];
const OPEN: Record<Mark, string> = { bold: "**", italic: "*", strike: "~~", highlight: "==", underline: "<u>" };
const CLOSE: Record<Mark, string> = { bold: "**", italic: "*", strike: "~~", highlight: "==", underline: "</u>" };

function marksOf(s: Styles): Set<Mark> {
  const m = new Set<Mark>();
  if (s.bold) m.add("bold");
  if (s.italic) m.add("italic");
  if (s.strike) m.add("strike");
  if (s.underline) m.add("underline");
  if (s.backgroundColor && s.backgroundColor !== "default") m.add("highlight");
  return m;
}

function codeSpan(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((r) => r.length));
  const fence = "`".repeat(longest + 1);
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return fence + pad + text + pad + fence;
}

function wikiLink(target: string, alias: string, table?: boolean) {
  const sep = table ? "\\|" : "|";
  return `[[${target}${alias ? sep + alias : ""}]]`;
}

export function inlineToMarkdown(nodes: Inline[], ctx: { table?: boolean } = {}): string {
  // Flatten links into styled runs so marks can be opened/closed around them.
  type Run = { text: string; styles: Styles; raw?: boolean };
  const runs: Run[] = [];
  for (const n of nodes) {
    if (n.type === "text") runs.push({ text: n.text, styles: n.styles ?? {} });
    else if (n.type === "link") {
      const inner = inlineToMarkdown(n.content as Inline[], ctx);
      const styles = (n.content[0] as TextNode | undefined)?.styles ?? {};
      runs.push({ text: `[${inner}](${linkHref(n.href)})`, styles: stripCode(styles), raw: true });
    } else if (n.type === "wikilink") {
      runs.push({ text: wikiLink(n.props.target, n.props.alias, ctx.table), styles: {}, raw: true });
    } else if (n.type === "rawInline") {
      runs.push({ text: n.props.md, styles: {}, raw: true });
    }
  }

  let out = "";
  const open: Mark[] = [];
  for (const run of runs) {
    const want = marksOf(run.styles);
    // Close marks that end here (and anything opened after them).
    let keep = open.length;
    for (let i = 0; i < open.length; i++) {
      if (!want.has(open[i])) {
        keep = i;
        break;
      }
    }
    while (open.length > keep) out += CLOSE[open.pop()!];
    for (const m of MARK_ORDER) {
      if (want.has(m) && !open.includes(m)) {
        out += OPEN[m];
        open.push(m);
      }
    }
    if (run.raw) out += run.text;
    else if (run.styles.code) out += codeSpan(run.text);
    else out += escapeText(run.text, ctx);
  }
  while (open.length) out += CLOSE[open.pop()!];
  return moveWhitespaceOutsideMarks(out);
}

function stripCode(s: Styles): Styles {
  const { code: _code, ...rest } = s;
  return rest;
}

function linkHref(href: string) {
  return /[\s()]/.test(href) ? `<${href}>` : href;
}

/** `** bold **` is not bold in CommonMark: move edge spaces outside the delimiters. */
function moveWhitespaceOutsideMarks(s: string): string {
  return s
    .replace(/(\*\*|\*|~~|==)(\s+)(?=\S)/g, (m, d: string, ws: string, offset: number, all: string) => {
      // Only for opening delimiters: preceded by start or whitespace/punctuation.
      const before = all[offset - 1];
      return before === undefined || /\s/.test(before) ? ws + d : m;
    })
    .replace(/(\S)(\s+)(\*\*|\*|~~|==)(?=\s|$|[.,;:!?)])/g, "$1$3$2");
}

// ---------------------------------------------------------------------------
// Blocks

function inlineContent(block: Block): Inline[] {
  return Array.isArray(block.content) ? (block.content as Inline[]) : [];
}

function plainContent(block: Block): string {
  if (typeof block.content === "string") return block.content;
  if (Array.isArray(block.content)) return (block.content as Inline[]).map((n) => (n.type === "text" ? n.text : "")).join("");
  return "";
}

/** Prefix every line; the first line can take a different prefix (list markers). */
function prefixLines(text: string, first: string, rest: string): string {
  return text
    .split("\n")
    .map((line, i) => (i === 0 ? first : line.length ? rest : rest.trimEnd()) + line)
    .join("\n");
}

function paragraphText(block: Block): string {
  return inlineToMarkdown(inlineContent(block))
    .split("\n")
    .map(escapeLineStart)
    .join("\n");
}

function isList(t: string) {
  return t === "bulletListItem" || t === "numberedListItem" || t === "checkListItem";
}

function blockToMarkdown(block: Block, numberHint: number): string {
  const props = block.props ?? {};
  const kids = block.children ?? [];
  switch (block.type) {
    case "paragraph":
      return withChildren(paragraphText(block), kids, "\t");
    case "heading": {
      const level = Math.min(6, Math.max(1, Number(props.level ?? 1)));
      return withChildren("#".repeat(level) + " " + inlineToMarkdown(inlineContent(block)).replace(/\n/g, " "), kids, "\t");
    }
    case "bulletListItem":
      return withChildren(prefixLines(paragraphText(block), "- ", "  "), kids, "\t");
    case "checkListItem": {
      const box = props.checked ? "- [x] " : "- [ ] ";
      return withChildren(prefixLines(paragraphText(block), box, "  "), kids, "\t");
    }
    case "numberedListItem": {
      const marker = `${numberHint}. `;
      return withChildren(prefixLines(paragraphText(block), marker, " ".repeat(marker.length)), kids, "\t");
    }
    case "quote": {
      const head = inlineToMarkdown(inlineContent(block));
      const body = [head, ...(kids.length ? [blocksToMarkdown(kids)] : [])].filter((s) => s.length).join("\n\n");
      return prefixLines(body || "", "> ", "> ");
    }
    case "callout": {
      const type = String(props.rawType || props.calloutType || "note");
      const fold = String(props.fold ?? "");
      const inline = inlineToMarkdown(inlineContent(block));
      const titled = Boolean(props.titled);
      const header = `[!${type}]${fold}${titled && inline ? " " + inline.replace(/\n/g, " ") : ""}`;
      const bodyParts: string[] = [];
      if (!titled && inline) bodyParts.push(paragraphText(block));
      if (kids.length) bodyParts.push(blocksToMarkdown(kids));
      const body = bodyParts.join("\n\n");
      return prefixLines(body ? header + "\n" + body : header, "> ", "> ");
    }
    case "codeBlock": {
      const code = plainContent(block);
      const longest = Math.max(2, ...(code.match(/^`{3,}/gm) ?? []).map((r) => r.length));
      const fence = "`".repeat(longest + 1);
      return `${fence}${props.language ?? ""}\n${code}\n${fence}`;
    }
    case "divider":
      return "---";
    case "table":
      return tableToMarkdown(block.content as TableContent);
    case "embed": {
      const target = String(props.target ?? "");
      const alias = String(props.alias ?? "");
      if (props.syntax === "markdown") return `![${alias}](${linkHref(target)})`;
      return "!" + wikiLink(target, alias);
    }
    case "rawMarkdown":
      return plainContent(block);
    default: {
      // Unknown blocks (e.g. pasted media): keep their text rather than lose it.
      const text = Array.isArray(block.content) ? paragraphText(block) : plainContent(block);
      return withChildren(text, kids, "\t");
    }
  }
}

function withChildren(head: string, kids: Block[], indent: string): string {
  if (!kids.length) return head;
  const inner = blocksToMarkdown(kids);
  const indented = inner
    .split("\n")
    .map((l) => (l.length ? indent + l : l))
    .join("\n");
  // List children follow immediately; other nested blocks need a blank line.
  const sep = isList(kids[0].type) ? "\n" : "\n\n";
  return head + sep + indented;
}

function tableToMarkdown(table: TableContent | undefined): string {
  if (!table || !table.rows?.length) return "";
  const rows = table.rows.map((r) =>
    r.cells.map((cell) => {
      const content = Array.isArray(cell) ? cell : ((cell as { content?: Inline[] }).content ?? []);
      return inlineToMarkdown(content, { table: true }).replace(/\n/g, "<br>");
    }),
  );
  const width = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => [...r, ...Array(width - r.length).fill("")];
  const line = (r: string[]) => "| " + pad(r).join(" | ") + " |";
  const [head, ...body] = rows;
  return [line(head), "| " + Array(width).fill("---").join(" | ") + " |", ...body.map(line)].join("\n");
}

function isEmptyParagraph(b: Block) {
  return b.type === "paragraph" && !b.children?.length && inlineToMarkdown(inlineContent(b)).trim() === "";
}

export function blocksToMarkdown(input: Block[]): string {
  // Markdown can't store runs of blank lines; empty paragraphs between blocks
  // (the "press Enter for space" habit) are dropped rather than saved as noise.
  const blocks = input.filter((b) => !isEmptyParagraph(b));
  const parts: string[] = [];
  let number = 0;
  let prev: Block | undefined;
  for (const block of blocks) {
    if (block.type === "numberedListItem") {
      number = prev?.type === "numberedListItem" ? number + 1 : Number(block.props?.start ?? 1);
    }
    const text = blockToMarkdown(block, number);
    if (prev) {
      // Items of the same list stay tight; everything else gets a blank line.
      const sameList =
        isList(prev.type) &&
        isList(block.type) &&
        (prev.type === block.type || (prev.type !== "numberedListItem" && block.type !== "numberedListItem"));
      parts.push(sameList ? "\n" : "\n\n");
    }
    parts.push(text);
    prev = block;
  }
  return parts.join("");
}

// Trailing empty paragraphs are an editor artifact (the cursor line), not content.
export function trimTrailingEmpty(blocks: Block[]): Block[] {
  const out = [...blocks];
  while (out.length) {
    const last = out[out.length - 1];
    const empty =
      last.type === "paragraph" && !(last.children?.length) && inlineToMarkdown(inlineContent(last)).trim() === "";
    if (!empty) break;
    out.pop();
  }
  return out;
}
