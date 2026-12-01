import { describe, expect, it } from "vitest";
import { matchFilter, parseBase } from "./base";
import { newBase, parseRule, ruleExpression, rulesOf, setSource, setViewRules, sourceOf, type Rule } from "./builder";

const rec = (props: Record<string, unknown>, path = "People/Ada.md", tags: string[] = []) => ({ path, mtime: 0, size: 1, properties: props as never, tags, links: [] });

describe("database builder", () => {
  it("round-trips rules through Bases expressions", () => {
    const rules: Rule[] = [
      { property: "status", op: "is", value: "active" },
      { property: "rating", op: ">=", value: "4" },
      { property: "Due date", op: "is not empty", value: "" },
      { property: "tags", op: "contains", value: "book" },
      { property: "role", op: "does not contain", value: "intern" },
    ];
    for (const r of rules) expect(parseRule(ruleExpression(r))).toEqual(r);
    expect(parseRule("file.name.startsWith(\"A\")")).toEqual({ raw: 'file.name.startsWith("A")' });
  });
  it("evaluates what it writes", () => {
    expect(matchFilter(ruleExpression({ property: "rating", op: ">=", value: "4" }), rec({ rating: 5 })).pass).toBe(true);
    expect(matchFilter(ruleExpression({ property: "rating", op: ">=", value: "4" }), rec({ rating: 3 })).pass).toBe(false);
    expect(matchFilter(ruleExpression({ property: "Due date", op: "is not empty", value: "" }), rec({ "Due date": "2026-12-01" })).pass).toBe(true);
    expect(matchFilter(ruleExpression({ property: "Due date", op: "is not empty", value: "" }), rec({})).pass).toBe(false);
  });
  it("creates a base from a source and reads it back", () => {
    const yaml = newBase({ source: { kind: "property", key: "type", value: "person" }, columns: ["company", "role"], layout: "cards" });
    const base = parseBase(yaml);
    expect(sourceOf(base.filters)).toEqual({ kind: "property", key: "type", value: "person" });
    expect(base.views[0]).toMatchObject({ type: "cards", order: ["file.name", "company", "role"] });
    expect(matchFilter(base.filters, rec({ type: "person" })).pass).toBe(true);
    expect(matchFilter(base.filters, rec({ type: "company" })).pass).toBe(false);
  });
  it("edits sources and rules but keeps everything else", () => {
    const start = `# My books\nfilters:\n  and:\n    - file.inFolder("Reading")\n    - file.ext == "md"\nformulas:\n  age: now() - file.ctime\nviews:\n  - type: table\n    name: All\n    order: [file.name, author]\n`;
    let next = setSource(start, { kind: "tag", tag: "book" });
    expect(next).toContain("# My books");
    expect(next).toContain("formulas:");
    expect(sourceOf(parseBase(next).filters)).toEqual({ kind: "tag", tag: "book" });
    expect(parseBase(next).filters).toEqual({ and: ['file.hasTag("book")', 'file.ext == "md"'] });
    next = setViewRules(next, 0, [{ property: "status", op: "is", value: "reading" }]);
    expect(rulesOf(parseBase(next).views[0].filters)).toEqual([{ property: "status", op: "is", value: "reading" }]);
    expect(sourceOf(parseBase(setSource(start, { kind: "folder", folder: "Books", subfolders: false })).filters)).toEqual({ kind: "folder", folder: "Books", subfolders: false });
  });
});
