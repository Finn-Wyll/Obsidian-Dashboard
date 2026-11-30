import { describe, expect, it } from "vitest";
import { extractLinks, extractTags, linkTextFor, resolveLink, rewriteLinks } from "./links";

const paths = ["Welcome.md", "Projects/Garden.md", "Archive/Garden.md", "img/a.png", "Reading/Deep Work.md"];

describe("links", () => {
  it("extracts wikilinks, embeds and md links, ignoring code", () => {
    const links = extractLinks("See [[A|x]] and ![[b.png]] and [c](C%20D.md).\n```\n[[NotThis]]\n```\n`[[nor]]`");
    expect(links).toEqual([
      { target: "A", embed: false },
      { target: "b.png", embed: true },
      { target: "C D.md", embed: false },
    ]);
  });
  it("ignores a stray [[ before a real link", () => {
    expect(extractLinks("Type [[ or @ to link, like [[Graph basics]].")).toEqual([{ target: "Graph basics", embed: false }]);
  });
  it("extracts tags from body and frontmatter", () => {
    expect(extractTags("---\ntags: [Project]\n---\nHi #idea/sub and #1984 not, #x1")).toEqual(["project", "idea/sub", "x1"]);
  });
  it("resolves by name, path and closeness", () => {
    expect(resolveLink("Welcome", "x.md", paths)).toBe("Welcome.md");
    expect(resolveLink("Archive/Garden", "x.md", paths)).toBe("Archive/Garden.md");
    expect(resolveLink("Garden", "Archive/Note.md", paths)).toBe("Archive/Garden.md");
    expect(resolveLink("deep work#Ch 2", "x.md", paths)).toBe("Reading/Deep Work.md");
    expect(resolveLink("a.png", "x.md", paths)).toBe("img/a.png");
    expect(resolveLink("Missing", "x.md", paths)).toBeNull();
  });
  it("picks the shortest unique link text", () => {
    expect(linkTextFor("Welcome.md", paths)).toBe("Welcome");
    expect(linkTextFor("Archive/Garden.md", paths)).toBe("Archive/Garden");
  });
  it("rewrites links after a rename, keeping headings and aliases", () => {
    const before = paths;
    const after = paths.map((p) => (p === "Welcome.md" ? "Start here.md" : p));
    const out = rewriteLinks("[[Welcome#Top|hi]] and [[Other]] and [x](Welcome.md)", "n.md", "Welcome.md", "Start here.md", before, after);
    expect(out).toBe("[[Start here#Top|hi]] and [[Other]] and [x](Start%20here.md)");
  });
});
