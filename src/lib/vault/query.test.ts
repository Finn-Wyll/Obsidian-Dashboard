import { describe, expect, it } from "vitest";
import { matchNote, parseQuery, propertyIndex } from "./query";
import type { Note } from "./store";

const note = (path: string, content: string, tags: string[] = []): Note => ({ path, content, mtime: 0, links: [], tags });
const book = note("Reading/Dune.md", "---\nauthor: Frank Herbert\nstatus: reading\nrating: 4\nfinished: 2026-11-02\ntags:\n  - book\n---\nDesert planet.", ["book"]);
const film = note("Films/Alien.md", "---\nstatus: watched\nrating: 5\n---\nIn space.");
const hit = (n: Note, q: string) => !!matchNote(n, parseQuery(q), () => n.content);

describe("property search", () => {
  it("parses terms", () => {
    expect(parseQuery('status:"in progress" rating>3 [author] -tag:x word').map((t) => t.kind)).toEqual(["prop", "cmp", "has", "tag", "text"]);
  });
  it("matches property values, comparisons and presence", () => {
    expect(hit(book, "status:read")).toBe(true);
    expect(hit(film, "status:read")).toBe(false);
    expect(hit(book, "rating>3")).toBe(true);
    expect(hit(book, "rating>=5")).toBe(false);
    expect(hit(book, "finished<2026-12-01")).toBe(true);
    expect(hit(book, "[author]")).toBe(true);
    expect(hit(film, "[author]")).toBe(false);
    expect(hit(book, "[status:reading]")).toBe(true);
    expect(hit(book, "Author:frank")).toBe(true);
  });
  it("finds plain words in property values and supports negation", () => {
    expect(matchNote(book, parseQuery("herbert"), () => "")?.reason).toBe("author: Frank Herbert");
    expect(hit(film, "-status:read")).toBe(true);
    expect(hit(book, "-status:read")).toBe(false);
    expect(hit(book, "tag:book path:Reading")).toBe(true);
  });
  it("indexes properties with types", () => {
    const idx = propertyIndex([book, film]);
    expect(idx.find((p) => p.key === "rating")).toMatchObject({ count: 2, type: "number" });
    expect(idx.find((p) => p.key === "finished")?.type).toBe("date");
  });
});
