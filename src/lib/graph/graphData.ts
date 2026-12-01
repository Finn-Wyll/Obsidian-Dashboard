import { isTemplatePath } from "../vault/templateFolder";
import type { Note } from "../vault/store";
import type { FileEntry } from "../backend";

export type GraphSettings = {
  search: string;
  showTags: boolean;
  showAttachments: boolean;
  hideUnresolved: boolean;
  showOrphans: boolean;
  centerStrength: number;
  repelStrength: number;
  linkStrength: number;
  linkDistance: number;
  colorGroups: { query: string; color: string }[];
};

export const DEFAULT_GRAPH: GraphSettings = {
  search: "",
  showTags: false,
  showAttachments: false,
  hideUnresolved: true,
  showOrphans: true,
  centerStrength: 0.52,
  repelStrength: 10,
  linkStrength: 1,
  linkDistance: 250,
  colorGroups: [],
};

/** Reads Obsidian's own `.obsidian/graph.json` so the graph looks the way the user set it up. */
export function parseGraphJson(text: string | null): GraphSettings {
  if (!text) return DEFAULT_GRAPH;
  try {
    const j = JSON.parse(text);
    const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
    return {
      search: typeof j.search === "string" ? j.search : "",
      showTags: Boolean(j.showTags),
      showAttachments: Boolean(j.showAttachments),
      hideUnresolved: j.hideUnresolved !== false,
      showOrphans: j.showOrphans !== false,
      centerStrength: num(j.centerStrength, DEFAULT_GRAPH.centerStrength),
      repelStrength: num(j.repelStrength, DEFAULT_GRAPH.repelStrength),
      linkStrength: num(j.linkStrength, DEFAULT_GRAPH.linkStrength),
      linkDistance: num(j.linkDistance, DEFAULT_GRAPH.linkDistance),
      colorGroups: Array.isArray(j.colorGroups)
        ? j.colorGroups
            .filter((g: { query?: string }) => g && typeof g.query === "string")
            .map((g: { query: string; color?: { rgb?: number } }) => ({
              query: g.query,
              color: "#" + ((g.color?.rgb ?? 0x888888) >>> 0).toString(16).padStart(6, "0"),
            }))
        : [],
    };
  } catch {
    return DEFAULT_GRAPH;
  }
}

export type GNode = {
  id: string;
  label: string;
  kind: "note" | "tag" | "attachment" | "unresolved";
  degree: number;
  color?: string;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
};
export type GLink = { source: string | GNode; target: string | GNode };

/** Obsidian-style search queries: path:, file:, tag:, or plain text. */
export function matchesQuery(query: string, node: GNode, note?: Note): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const terms = q.split(/\s+/);
  return terms.every((t) => {
    const neg = t.startsWith("-");
    const term = neg ? t.slice(1) : t;
    let hit: boolean;
    if (term.startsWith("path:")) hit = node.id.toLowerCase().includes(term.slice(5).replace(/^"|"$/g, ""));
    else if (term.startsWith("file:")) hit = node.label.toLowerCase().includes(term.slice(5).replace(/^"|"$/g, ""));
    else if (term.startsWith("tag:")) {
      const tag = term.slice(4).replace(/^#/, "");
      hit = !!note?.tags.some((x) => x === tag || x.startsWith(tag + "/")) || (node.kind === "tag" && node.label.slice(1) === tag);
    } else hit = node.label.toLowerCase().includes(term) || !!note?.content.toLowerCase().includes(term);
    return neg ? !hit : hit;
  });
}

export function buildGraph(
  notes: Record<string, Note>,
  files: FileEntry[],
  s: GraphSettings,
  focus?: { path: string; depth: number },
): { nodes: GNode[]; links: GLink[] } {
  const nodes = new Map<string, GNode>();
  const links: GLink[] = [];
  const add = (id: string, kind: GNode["kind"], label: string) => {
    if (!nodes.has(id)) nodes.set(id, { id, label, kind, degree: 0 });
    return nodes.get(id)!;
  };
  const md = Object.values(notes).filter((n) => /\.md$/i.test(n.path) && !isTemplatePath(n.path));
  for (const n of md) add(n.path, "note", n.path.split("/").pop()!.replace(/\.md$/i, ""));
  const fileSet = new Set(files.map((f) => f.path));

  for (const n of md) {
    for (const l of n.links) {
      let target: string;
      if (l.resolved) {
        if (l.resolved === n.path) continue;
        if (!/\.md$/i.test(l.resolved)) {
          if (!s.showAttachments || !fileSet.has(l.resolved)) continue;
          add(l.resolved, "attachment", l.resolved.split("/").pop()!);
        }
        target = l.resolved;
      } else {
        if (s.hideUnresolved) continue;
        target = "?" + l.target.split("#")[0];
        add(target, "unresolved", l.target.split("#")[0]);
      }
      links.push({ source: n.path, target });
    }
    if (s.showTags) {
      for (const t of n.tags) {
        add("#" + t, "tag", "#" + t);
        links.push({ source: n.path, target: "#" + t });
      }
    }
  }

  // De-duplicate edges (A→B and B→A draw as one line).
  const seen = new Set<string>();
  let unique = links.filter((l) => {
    const a = String(l.source);
    const b = String(l.target);
    const key = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  for (const l of unique) {
    nodes.get(String(l.source))!.degree++;
    nodes.get(String(l.target))!.degree++;
  }

  let list = [...nodes.values()];
  if (focus) {
    const keep = new Set([focus.path]);
    let frontier = [focus.path];
    for (let d = 0; d < focus.depth; d++) {
      const next: string[] = [];
      for (const l of unique) {
        const a = String(l.source);
        const b = String(l.target);
        if (frontier.includes(a) && !keep.has(b)) next.push(b);
        if (frontier.includes(b) && !keep.has(a)) next.push(a);
      }
      next.forEach((x) => keep.add(x));
      frontier = next;
    }
    list = list.filter((n) => keep.has(n.id));
  } else {
    if (!s.showOrphans) list = list.filter((n) => n.degree > 0);
    if (s.search.trim()) list = list.filter((n) => matchesQuery(s.search, n, notes[n.id]));
  }
  const ids = new Set(list.map((n) => n.id));
  unique = unique.filter((l) => ids.has(String(l.source)) && ids.has(String(l.target)));

  for (const n of list) {
    const g = s.colorGroups.find((cg) => matchesQuery(cg.query, n, notes[n.id]));
    if (g) n.color = g.color;
  }
  return { nodes: list, links: unique };
}
