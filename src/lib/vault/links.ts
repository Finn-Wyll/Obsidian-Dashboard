// Link extraction and resolution, following Obsidian's rules closely enough
// that our graph and backlinks match what Obsidian shows.
import { splitFrontmatter, parseProperties } from "../markdown/note";

export type LinkRef = { target: string; embed: boolean };

/** Remove fenced code, inline code and comments so links inside them are ignored. */
function stripCode(text: string): string {
  return text
    .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, "")
    .replace(/`[^`\n]*`/g, "")
    .replace(/%%[\s\S]*?%%/g, "");
}

export function extractLinks(content: string): LinkRef[] {
  const { body } = splitFrontmatter(content);
  const text = stripCode(body);
  const out: LinkRef[] = [];
  const wiki = /(!?)\[\[([^[\]\n]+?)\]\]/g;
  for (let m; (m = wiki.exec(text)); ) {
    const target = m[2].split(/\\?\|/)[0].trim();
    if (target) out.push({ target, embed: m[1] === "!" });
  }
  // Markdown links to local notes: [text](Some%20Note.md)
  const mdLink = /(!?)\[[^\]\n]*\]\(([^)\s]+?\.md)(#[^)]*)?\)/g;
  for (let m; (m = mdLink.exec(text)); ) {
    if (/^[a-z]+:\/\//i.test(m[2])) continue;
    try {
      out.push({ target: decodeURIComponent(m[2]), embed: m[1] === "!" });
    } catch {
      out.push({ target: m[2], embed: m[1] === "!" });
    }
  }
  return out;
}

export function extractTags(content: string): string[] {
  const { raw, body } = splitFrontmatter(content);
  const tags = new Set<string>();
  const { properties } = parseProperties(raw);
  const fm = properties.tags ?? properties.tag;
  const fmList = Array.isArray(fm) ? fm : typeof fm === "string" ? fm.split(/[,\s]+/) : [];
  for (const t of fmList) if (t) tags.add(t.replace(/^#/, "").toLowerCase());
  const text = stripCode(body);
  const re = /(^|[\s(])#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu;
  for (let m; (m = re.exec(text)); ) tags.add(m[2].toLowerCase());
  return [...tags];
}

export function baseName(path: string): string {
  const name = path.split("/").pop() ?? path;
  return name.replace(/\.md$/i, "");
}

export function stripLinkSubpath(target: string): string {
  return target.split("#")[0].split("^")[0].trim();
}

/**
 * Resolve a link target to a vault path. Obsidian matches by file name first
 * (shortest-path links), and by path when the link contains a folder.
 */
export function resolveLink(target: string, from: string, paths: string[]): string | null {
  const clean = stripLinkSubpath(target).replace(/^\.?\//, "");
  if (!clean) return from; // [[#Heading]] points at the same note
  const lower = clean.toLowerCase();
  const hasExt = /\.[a-z0-9]+$/i.test(clean) && !/\.md$/i.test(clean) ? true : /\.md$/i.test(clean);
  const candidates = hasExt ? [lower] : [lower + ".md", lower];

  // 1. Exact vault path.
  for (const c of candidates) {
    const hit = paths.find((p) => p.toLowerCase() === c);
    if (hit) return hit;
  }
  // 2. Relative to the linking note's folder.
  const folder = from.includes("/") ? from.slice(0, from.lastIndexOf("/") + 1).toLowerCase() : "";
  for (const c of candidates) {
    const hit = paths.find((p) => p.toLowerCase() === folder + c);
    if (hit) return hit;
  }
  // 3. Path suffix (links written with partial folders) or bare file name.
  const matches = paths.filter((p) => {
    const pl = p.toLowerCase();
    return candidates.some((c) => pl === c || pl.endsWith("/" + c));
  });
  if (!matches.length) return null;
  // Prefer the closest one, like Obsidian does for duplicate names.
  matches.sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
  return matches[0];
}

/** The shortest link text that still resolves uniquely to `path`. */
export function linkTextFor(path: string, paths: string[]): string {
  const name = path.split("/").pop()!;
  const withoutExt = /\.md$/i.test(name) ? name.slice(0, -3) : name;
  const sameName = paths.filter((p) => (p.split("/").pop() ?? "").toLowerCase() === name.toLowerCase());
  if (sameName.length <= 1) return withoutExt;
  return /\.md$/i.test(path) ? path.slice(0, -3) : path;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Rewrite links in `content` that pointed at `oldPath` so they point at `newPath`.
 * Used when the Obsidian CLI is not available to do it for us.
 */
export function rewriteLinks(
  content: string,
  fromNote: string,
  oldPath: string,
  newPath: string,
  pathsBefore: string[],
  pathsAfter: string[],
): string {
  if (!content.includes("[[") && !content.includes("](")) return content;
  const newText = linkTextFor(newPath, pathsAfter);
  let out = content.replace(/(!?)\[\[([^\]\n]+?)\]\]/g, (whole, bang: string, inner: string) => {
    const [targetPart, ...aliasParts] = inner.split(/(\\?\|)/);
    const sub = targetPart.match(/[#^].*$/)?.[0] ?? "";
    const target = targetPart.slice(0, targetPart.length - sub.length);
    if (!target.trim()) return whole;
    if (resolveLink(target, fromNote, pathsBefore) !== oldPath) return whole;
    const keepExt = /\.md$/i.test(target.trim()) && /\.md$/i.test(newPath);
    const text = keepExt ? newText + ".md" : /\.md$/i.test(newPath) ? newText : newPath;
    return `${bang}[[${text}${sub}${aliasParts.join("")}]]`;
  });
  out = out.replace(/(!?\[[^\]\n]*\]\()([^)\s]+?\.md)(#[^)]*)?\)/g, (whole, pre: string, href: string, hash = "") => {
    let decoded = href;
    try {
      decoded = decodeURIComponent(href);
    } catch {
      /* keep raw */
    }
    if (resolveLink(decoded, fromNote, pathsBefore) !== oldPath) return whole;
    return `${pre}${encodeURI(newPath)}${hash})`;
  });
  return out;
}

export { escapeRe };
