// Conversions between an Obsidian note and other formats (Supported File Formats):
// Markdown (as is), plain text and Word (.docx). Pure functions, so they can be tested.
import MarkdownIt from "markdown-it";
import type { Token } from "markdown-it";
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild,
} from "docx";
import { splitFrontmatter } from "../markdown/note";

const md = new MarkdownIt({ html: false, linkify: true });

/**
 * Obsidian syntax that other apps don't understand, reduced to what a reader
 * would see in Obsidian: links show their text, callouts their title, tasks a box.
 */
export function readableMarkdown(text: string): string {
  let body = splitFrontmatter(text.replace(/\r\n?/g, "\n")).body;
  body = body.replace(/%%[\s\S]*?%%/g, "");
  body = body.replace(/!\[\[([^\]]+)\]\]/g, (_, inner: string) => `[${inner.split("|")[0].split("#")[0].trim()}]`);
  body = body.replace(/\[\[([^\]]+)\]\]/g, (_, inner: string) => {
    const [target, alias] = inner.split("|");
    return (alias ?? target.split("#").pop() ?? target).trim() || target.trim();
  });
  body = body.replace(/==([^=\n]+)==/g, "$1");
  // > [!warning]- Budget  ->  > **Budget**  (or the type's name when untitled)
  body = body.replace(/^(\s*(?:>\s*)+)\[!([\w-]+)\][+-]?[ \t]*(.*)$/gm, (_, q: string, type: string, title: string) => {
    const t = title.trim() || type.charAt(0).toUpperCase() + type.slice(1);
    return `${q}**${t}**`;
  });
  body = body.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[( |x|X)\]\s/gm, (_, p: string, c: string) => `${p}${c === " " ? "☐" : "☑"} `);
  return body.trim() + "\n";
}

// ------------------------------------------------------------------ plain text

export function toPlainText(text: string): string {
  const tokens = md.parse(readableMarkdown(text), {});
  const out: string[] = [];
  const lists: { ordered: boolean; n: number }[] = [];
  let quote = 0;
  let row: string[] = [];
  let prefix = "";
  for (const t of tokens) {
    switch (t.type) {
      case "bullet_list_open":
        lists.push({ ordered: false, n: 0 });
        break;
      case "ordered_list_open":
        lists.push({ ordered: true, n: Number(t.attrGet("start") ?? 1) - 1 });
        break;
      case "bullet_list_close":
      case "ordered_list_close":
        lists.pop();
        if (!lists.length) out.push("");
        break;
      case "list_item_open": {
        const l = lists[lists.length - 1];
        l.n++;
        prefix = "  ".repeat(lists.length - 1) + (l.ordered ? `${l.n}. ` : "• ");
        break;
      }
      case "blockquote_open":
        quote++;
        break;
      case "blockquote_close":
        quote--;
        break;
      case "inline": {
        if (/^t[hd]_open$/.test(tokens[tokens.indexOf(t) - 1]?.type ?? "")) {
          row.push(inlineText(t));
          break;
        }
        const q = quote ? "  ".repeat(quote) : "";
        const lines = inlineText(t).split("\n");
        out.push(...lines.map((l, i) => q + (i === 0 ? prefix : " ".repeat(prefix.length)) + l));
        prefix = "";
        break;
      }
      case "paragraph_close":
      case "heading_close":
        if (!lists.length) out.push("");
        break;
      case "fence":
      case "code_block":
        out.push(...t.content.replace(/\n$/, "").split("\n"), "");
        break;
      case "hr":
        out.push("――――――――", "");
        break;
      case "tr_open":
        row = [];
        break;
      case "tr_close":
        out.push(row.join("\t"));
        break;
      case "table_close":
        out.push("");
        break;
    }
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

function inlineText(t: Token): string {
  return (t.children ?? [])
    .map((c) => (c.type === "softbreak" || c.type === "hardbreak" ? "\n" : c.type === "image" ? `[${c.content || "image"}]` : c.content))
    .join("");
}

// ------------------------------------------------------------------ Word

type Marks = { bold?: boolean; italics?: boolean; strike?: boolean; code?: boolean };

function runs(t: Token): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  const marks: Marks = {};
  let link: { href: string; children: TextRun[] } | null = null;
  const run = (text: string, extra: Marks = {}) => {
    const m = { ...marks, ...extra };
    const r = new TextRun({
      text,
      bold: m.bold,
      italics: m.italics,
      strike: m.strike,
      font: m.code ? "Menlo" : undefined,
      shading: m.code ? { type: ShadingType.CLEAR, fill: "F1F1EF", color: "auto" } : undefined,
      style: link ? "Hyperlink" : undefined,
    });
    if (link) link.children.push(r);
    else out.push(r);
  };
  for (const c of t.children ?? []) {
    switch (c.type) {
      case "text":
        run(c.content);
        break;
      case "code_inline":
        run(c.content, { code: true });
        break;
      case "strong_open":
        marks.bold = true;
        break;
      case "strong_close":
        marks.bold = false;
        break;
      case "em_open":
        marks.italics = true;
        break;
      case "em_close":
        marks.italics = false;
        break;
      case "s_open":
        marks.strike = true;
        break;
      case "s_close":
        marks.strike = false;
        break;
      case "softbreak":
      case "hardbreak":
        out.push(new TextRun({ break: 1 }));
        break;
      case "link_open":
        link = { href: String(c.attrGet("href") ?? ""), children: [] };
        break;
      case "link_close":
        if (link) out.push(new ExternalHyperlink({ link: link.href, children: link.children }));
        link = null;
        break;
      case "image":
        run(`[${c.content || "image"}]`, { italics: true });
        break;
    }
  }
  return out;
}

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];

export async function toDocx(text: string, title: string): Promise<Blob> {
  const tokens = md.parse(readableMarkdown(text), {});
  const body: (Paragraph | Table)[] = [new Paragraph({ text: title, heading: HeadingLevel.TITLE })];
  const lists: { ordered: boolean; instance: number }[] = [];
  let instances = 0;
  let quote = 0;
  let heading: number | null = null;
  let table: TableRow[] | null = null;
  let cells: TableCell[] = [];
  let header = false;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    switch (t.type) {
      case "heading_open":
        heading = Number(t.tag.slice(1)) - 1;
        break;
      case "heading_close":
        heading = null;
        break;
      case "bullet_list_open":
        lists.push({ ordered: false, instance: 0 });
        break;
      case "ordered_list_open":
        lists.push({ ordered: true, instance: ++instances });
        break;
      case "bullet_list_close":
      case "ordered_list_close":
        lists.pop();
        break;
      case "blockquote_open":
        quote++;
        break;
      case "blockquote_close":
        quote--;
        break;
      case "table_open":
        table = [];
        break;
      case "thead_open":
        header = true;
        break;
      case "thead_close":
        header = false;
        break;
      case "tr_open":
        cells = [];
        break;
      case "tr_close":
        table?.push(new TableRow({ children: cells, tableHeader: header }));
        break;
      case "table_close":
        if (table?.length) body.push(new Table({ rows: table, width: { size: 100, type: WidthType.PERCENTAGE } }));
        table = null;
        break;
      case "inline": {
        if (table) {
          const p = new Paragraph({ children: runs(t) });
          cells.push(new TableCell({ children: [p], shading: header ? { type: ShadingType.CLEAR, fill: "F1F1EF", color: "auto" } : undefined }));
          break;
        }
        const l = lists[lists.length - 1];
        const level = Math.min(lists.length - 1, 8);
        // Only the first paragraph of a list item carries the bullet.
        const first = tokens[i - 2]?.type === "list_item_open";
        body.push(
          new Paragraph({
            children: runs(t),
            heading: heading !== null ? HEADINGS[heading] : undefined,
            bullet: l && !l.ordered && first ? { level } : undefined,
            numbering: l && l.ordered && first ? { reference: "numbers", level, instance: l.instance } : undefined,
            indent: l && !first ? { left: 720 * (level + 1) } : quote ? { left: 480 * quote } : undefined,
            border: quote ? { left: { style: BorderStyle.SINGLE, size: 12, color: "B5B5B0", space: 10 } } : undefined,
          }),
        );
        break;
      }
      case "fence":
      case "code_block":
        body.push(
          new Paragraph({
            shading: { type: ShadingType.CLEAR, fill: "F4F4F2", color: "auto" },
            children: t.content
              .replace(/\n$/, "")
              .split("\n")
              .map((line, j) => new TextRun({ text: line, font: "Menlo", size: 19, break: j ? 1 : 0 })),
          }),
        );
        break;
      case "hr":
        body.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "C9C9C4", space: 1 } } }));
        break;
    }
  }

  const doc = new Document({
    title,
    creator: "Inkwell",
    numbering: {
      config: [
        {
          reference: "numbers",
          levels: Array.from({ length: 9 }, (_, level) => ({
            level,
            format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level % 3],
            text: `%${level + 1}.`,
            alignment: AlignmentType.START,
            style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
          })),
        },
      ],
    },
    sections: [{ children: body }],
  });
  return Packer.toBlob(doc);
}

// ------------------------------------------------------------------ import

/** A plain text file as a note: same paragraphs, nothing accidentally turned into Markdown. */
export function fromPlainText(text: string): string {
  return (
    text
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map((l) => l.replace(/^(\s*)([#>]|[-*+](?=\s)|\d+[.)](?=\s)|```|~~~|---$|\|)/, "$1\\$2"))
      .map((l) => l.replace(/\[\[/g, "\\[\\[").replace(/%%/g, "\\%\\%"))
      .join("\n")
      .trim() + "\n"
  );
}
