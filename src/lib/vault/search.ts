import { splitFrontmatter } from "../markdown/note";
import { isTemplatePath } from "./templateFolder";
import type { Note } from "./store";

export type SearchHit = {
  path: string;
  title: string;
  folder: string;
  /** Text around the match: [before, match, after]. */
  snippet?: [string, string, string];
};

function findSnippet(text: string, q: string): [string, string, string] | undefined {
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return undefined;
  const start = Math.max(0, i - 40);
  return [(start ? "…" : "") + text.slice(start, i), text.slice(i, i + q.length), text.slice(i + q.length, i + q.length + 80)];
}

/** Title matches first, then text matches; recent pages when the query is empty. */
export function searchNotes(notes: Record<string, Note>, query: string, limit = 40): SearchHit[] {
  const q = query.trim().toLowerCase();
  const tag = q.match(/^#([^\s#]+)$/)?.[1];
  return Object.values(notes)
    .filter((n) => !isTemplatePath(n.path))
    .filter((n) => !tag || n.tags.some((t) => t.toLowerCase() === tag || t.toLowerCase().startsWith(tag + "/")))
    .map((n) => {
      const title = n.path.split("/").pop()!.replace(/\.(md|base)$/i, "");
      const lower = title.toLowerCase();
      let score = -1;
      let snippet: SearchHit["snippet"];
      if (!q || tag) score = 10 - Math.min(9, (Date.now() - n.mtime) / 864e5);
      else if (lower === q) score = 100;
      else if (lower.startsWith(q)) score = 80;
      else if (lower.includes(q)) score = 60;
      else {
        snippet = findSnippet(splitFrontmatter(n.content).body.replace(/\s+/g, " "), q);
        if (snippet) score = 20;
      }
      return { n, title, score, snippet };
    })
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score || b.n.mtime - a.n.mtime)
    .slice(0, limit)
    .map(({ n, title, snippet }) => ({
      path: n.path,
      title,
      folder: n.path.includes("/") ? n.path.slice(0, n.path.lastIndexOf("/")) : "",
      snippet,
    }));
}
