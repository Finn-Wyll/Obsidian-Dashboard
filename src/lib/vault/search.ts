import { splitFrontmatter } from "../markdown/note";
import { isTemplatePath } from "./templateFolder";
import { matchNote, parseQuery } from "./query";
import type { Note } from "./store";

export type SearchHit = {
  path: string;
  title: string;
  folder: string;
  /** Text around the match: [before, match, after]. */
  snippet?: [string, string, string];
  /** The property that matched, e.g. "status: active". */
  reason?: string;
};

function findSnippet(text: string, q: string): [string, string, string] | undefined {
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return undefined;
  const start = Math.max(0, i - 40);
  return [(start ? "…" : "") + text.slice(start, i), text.slice(i, i + q.length), text.slice(i + q.length, i + q.length + 80)];
}

/**
 * Title matches first, then property and text matches; recent pages when the
 * query is empty. Understands property terms (see query.ts): status:active,
 * rating>3, [author], tag:book, path:Projects, -status:done.
 */
export function searchNotes(notes: Record<string, Note>, query: string, limit = 40): SearchHit[] {
  const q = query.trim().toLowerCase();
  const terms = parseQuery(query.trim());
  const words = terms.filter((t) => t.kind === "text" && !t.not).map((t) => (t as { text: string }).text.toLowerCase());
  const first = words[0] ?? "";
  return Object.values(notes)
    .filter((n) => !isTemplatePath(n.path))
    .map((n) => {
      const title = n.path.split("/").pop()!.replace(/\.(md|base)$/i, "");
      const lower = title.toLowerCase();
      let body: string | null = null;
      const getBody = () => (body ??= splitFrontmatter(n.content).body.replace(/\s+/g, " "));
      if (!q) return { n, title, score: 10 - Math.min(9, (Date.now() - n.mtime) / 864e5), snippet: undefined as SearchHit["snippet"], reason: undefined as string | undefined };
      const m = matchNote(n, terms, getBody);
      if (!m) return { n, title, score: -1, snippet: undefined, reason: undefined };
      let score = 30;
      let snippet: SearchHit["snippet"];
      if (first && lower === words.join(" ")) score = 100;
      else if (first && lower.startsWith(first)) score = 80;
      else if (m.inTitle) score = 60;
      else if (first) snippet = findSnippet(getBody(), first);
      if (!words.length) score = 40 - Math.min(9, (Date.now() - n.mtime) / 864e5);
      return { n, title, score, snippet, reason: m.reason };
    })
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score || b.n.mtime - a.n.mtime)
    .slice(0, limit)
    .map(({ n, title, snippet, reason }) => ({
      path: n.path,
      title,
      folder: n.path.includes("/") ? n.path.slice(0, n.path.lastIndexOf("/")) : "",
      snippet,
      reason,
    }));
}
