import { describe, expect, it } from "vitest";
import { matchFilter, parseBase, runView, targetFolder, type FileRecord } from "./base";

const rec = (path: string, properties = {}, tags: string[] = []): FileRecord => ({
  path,
  mtime: 0,
  size: 1,
  properties,
  tags,
  links: [],
});

describe("bases", () => {
  it("evaluates folder, tag and property filters", () => {
    const r = rec("Reading/Deep Work.md", { status: "Reading", rating: 4 }, ["reading"]);
    expect(matchFilter('file.inFolder("Reading")', r).pass).toBe(true);
    expect(matchFilter('file.hasTag("reading") && rating >= 4', r).pass).toBe(true);
    expect(matchFilter('status != "Finished"', r).pass).toBe(true);
    expect(matchFilter({ not: ['note.status == "Reading"'] }, r).pass).toBe(false);
    expect(matchFilter('file.name.contains("deep")', r).pass).toBe(true);
  });
  it("reports unsupported expressions without hiding rows", () => {
    const res = matchFilter("file.backlinks.length > 2", rec("a.md"));
    expect(res.pass).toBe(true);
    expect(res.unsupported.length).toBe(1);
  });
  it("runs a view with sort", () => {
    const base = parseBase(
      'filters:\n  and:\n    - file.inFolder("R")\nviews:\n  - type: table\n    name: T\n    order: [file.name, rating]\n    sort:\n      - property: rating\n        direction: DESC\n',
    );
    const { rows } = runView(base, base.views[0], [
      rec("R/a.md", { rating: 2 }),
      rec("R/b.md", { rating: 5 }),
      rec("X/c.md", { rating: 9 }),
    ]);
    expect(rows.map((r) => r.path)).toEqual(["R/b.md", "R/a.md"]);
    expect(targetFolder(base)).toBe("R");
  });
});
