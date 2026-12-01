import { describe, expect, it } from "vitest";
import { markdownToBlocks } from "./parse";
import { blocksToMarkdown } from "./serialize";
import { parseNote, serializeNote, stringifyProperties } from "./note";

const rt = (s: string) => blocksToMarkdown(markdownToBlocks(s));

describe("round trip is stable for canonical Obsidian markdown", () => {
  const cases: Record<string, string> = {
    paragraph: "Hello world",
    headings: "# One\n\n## Two\n\n#### Four",
    marks: "Some **bold**, *italic*, ~~gone~~, ==lit== and `code`.",
    nestedMarks: "A ***both*** word and **bold *mixed* run**.",
    wikilinks: "See [[Hebrews 9:27]] and [[Note#Heading|alias]] here.",
    tags: "Tagged #project/active and #idea.",
    links: "A [site](https://example.com) link.",
    bullets: "- one\n- two\n\t- nested\n- three",
    numbers: "1. first\n2. second\n3. third",
    numbersStart: "4. four\n5. five",
    tasks: "- [ ] todo\n- [x] done",
    quote: "> Quoted text\n> second line",
    callout: "> [!quote]\n> [[Hebrews 9:27]]",
    calloutTitled: "> [!warning] Careful\n> Body text",
    calloutFold: "> [!faq]- Collapsed\n> Hidden body",
    calloutMulti: "> [!note] Title\n> First para\n>\n> - item\n> - item two",
    code: "```js\nconst x = 1;\n```",
    divider: "Above\n\n---\n\nBelow",
    embed: "![[diagram.png|300]]",
    image: "![alt text](https://example.com/a.png)",
    math: "$$\n\\frac{a}{b}\n$$",
    comment: "%%\nhidden\n%%",
    footnote: "Text[^1].\n\n[^1]: https://example.com",
    inlineMath: "Euler $e^{i\\pi} + 1 = 0$ done.",
    blockId: "Linkable paragraph ^my-id",
    escapes: "2 \\* 3 and snake_case and \\_under\\_",
    html: "<div>raw</div>",
    table: "| A | B |\n| --- | --- |\n| [[x\\|y]] | 2 |",
    hardBreak: "line one\nline two",
  };
  for (const [name, src] of Object.entries(cases)) {
    it(name, () => {
      expect(rt(src)).toBe(src);
    });
  }
});

describe("parsing into blocks", () => {
  it("maps callouts with aliases", () => {
    const [b] = markdownToBlocks("> [!cite] Who\n> text");
    expect(b.type).toBe("callout");
    expect(b.props).toMatchObject({ calloutType: "quote", rawType: "cite", titled: true });
  });
  it("puts untitled callout body next to the icon", () => {
    const [b] = markdownToBlocks("> [!quote]\n> [[Hebrews 9:27]]");
    expect(b.props?.titled).toBe(false);
    expect(b.content).toEqual([{ type: "wikilink", props: { target: "Hebrews 9:27", alias: "" } }]);
  });
  it("nests list children", () => {
    const [b] = markdownToBlocks("- a\n\t- b");
    expect(b.children?.[0].type).toBe("bulletListItem");
  });
});

describe("serializing editor output", () => {
  it("drops empty paragraphs between blocks", () => {
    expect(
      blocksToMarkdown([
        { type: "paragraph", content: [{ type: "text", text: "a", styles: {} }] },
        { type: "paragraph", content: [] },
        { type: "paragraph", content: [] },
        { type: "paragraph", content: [{ type: "text", text: "b", styles: {} }] },
      ]),
    ).toBe("a\n\nb");
  });
  it("puts callout children inside the callout", () => {
    expect(
      blocksToMarkdown([
        {
          type: "callout",
          props: { calloutType: "note", rawType: "note", fold: "-", titled: true },
          content: [{ type: "text", text: "Details", styles: {} }],
          children: [{ type: "paragraph", content: [{ type: "text", text: "Body", styles: {} }] }],
        },
      ]),
    ).toBe("> [!note]- Details\n> Body");
  });
});

describe("notes", () => {
  it("keeps frontmatter verbatim when untouched", () => {
    const src = "---\ntitle: X # comment\ntags:\n  - a\n---\nBody\n";
    const n = parseNote(src);
    expect(n.properties).toEqual({ title: "X", tags: ["a"] });
    expect(serializeNote(n.frontmatterRaw, n.blocks)).toBe(src);
  });
  it("updates one property and keeps comments", () => {
    const raw = "title: X # comment\nstatus: draft";
    const out = stringifyProperties(raw, { title: "X", status: "done" });
    expect(out).toContain("# comment");
    expect(out).toContain("status: done");
  });
});

import { moveProperty, renameProperty, stringifyProperties as writeProps } from "./note";
describe("property order and names", () => {
  const raw = "title: A # the title\nstatus: draft\nrating: 3";
  it("writes properties in their new order, keeping comments", () => {
    const props = moveProperty({ title: "A", status: "draft", rating: 3 }, "rating", 0);
    expect(writeProps(raw, props)).toBe("rating: 3\ntitle: A # the title\nstatus: draft");
  });
  it("renames in place", () => {
    const props = renameProperty({ title: "A", status: "draft", rating: 3 }, "status", "stage");
    expect(Object.keys(props)).toEqual(["title", "stage", "rating"]);
    expect(writeProps(raw, props)).toBe("title: A # the title\nstage: draft\nrating: 3");
    expect(renameProperty({ a: 1, b: 2 }, "a", "b")).toEqual({ a: 1, b: 2 });
  });
});
