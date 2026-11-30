import { describe, expect, it } from "vitest";
import mammoth from "mammoth";
import { fromPlainText, readableMarkdown, toDocx, toPlainText } from "./convert";

const NOTE = `---
status: draft
---
Intro with a [[Plant list|plant list]] and [[Deep Work]] and ==highlight==.

## Decisions

1. Keep the lemon tree
2. Move the beds
   - north fence

- [ ] Call the contractor
- [x] Order seedlings

> [!warning]- Budget
> Paving came in at **twice** the estimate.

| Plant | Water |
| --- | --- |
| Lemon | Weekly |

\`\`\`
code here
\`\`\`
%% hidden comment %%
`;

describe("readableMarkdown", () => {
  it("drops frontmatter and comments and resolves Obsidian syntax", () => {
    const r = readableMarkdown(NOTE);
    expect(r).not.toContain("status: draft");
    expect(r).not.toContain("hidden comment");
    expect(r).toContain("a plant list and Deep Work and highlight.");
    expect(r).toContain("> **Budget**");
    expect(r).toContain("- ☐ Call the contractor");
    expect(r).toContain("- ☑ Order seedlings");
  });
});

describe("toPlainText", () => {
  it("keeps structure without markup", () => {
    const t = toPlainText(NOTE);
    expect(t).toContain("Decisions\n\n1. Keep the lemon tree\n2. Move the beds\n  • north fence");
    expect(t).toContain("• ☐ Call the contractor");
    expect(t).toContain("  Paving came in at twice the estimate.");
    expect(t).toContain("Plant\tWater\nLemon\tWeekly");
    expect(t).toContain("code here");
    expect(t).not.toMatch(/[#*|[\]]{2}/);
  });
});

describe("toDocx", () => {
  it("produces a Word file with headings, lists and tables", async () => {
    const blob = await toDocx(NOTE, "Garden");
    const buf = Buffer.from(await blob.arrayBuffer());
    expect(buf.subarray(0, 2).toString()).toBe("PK");
    const { value } = await mammoth.convertToHtml({ buffer: buf });
    expect(value).toContain("<h2>Decisions</h2>");
    expect(value).toContain("<strong>twice</strong>");
    expect(value).toMatch(/<table>.*Lemon.*Weekly.*<\/table>/s);
    expect(value).toContain("Keep the lemon tree");
  });
});

describe("fromPlainText", () => {
  it("escapes characters that would become Markdown", () => {
    expect(fromPlainText("# not a heading\n- not a list\nplain [[x]]\r\n")).toBe("\\# not a heading\n\\- not a list\nplain \\[\\[x]]\n");
  });
});
