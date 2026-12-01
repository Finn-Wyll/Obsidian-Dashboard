import { useMemo } from "react";
import { splitFrontmatter } from "../lib/markdown/note";
import { useVault } from "../lib/vault/store";

export type Heading = { level: number; text: string; nth: number };

/** Headings in a note, outside code blocks, with Markdown and link syntax stripped. */
export function headingsOf(content: string): Heading[] {
  const out: Heading[] = [];
  let fence: string | null = null;
  for (const line of splitFrontmatter(content).body.split("\n")) {
    const f = line.match(/^\s*(```|~~~)/);
    if (f) fence = fence === f[1] ? null : (fence ?? f[1]);
    if (fence) continue;
    const m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!m) continue;
    const text = m[2]
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
      .replace(/\[\[([^\]]+)\]\]/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/[*_`~=]/g, "")
      .trim();
    const nth = out.filter((h) => h.text === text).length;
    out.push({ level: m[1].length, text, nth });
  }
  return out;
}

/** Scrolls the page to a heading block in the editor. */
export function scrollToHeading(h: Heading) {
  const els = [...document.querySelectorAll<HTMLElement>('.note-editor .bn-block-content[data-content-type="heading"]')].filter(
    (el) => (el.textContent ?? "").trim() === h.text,
  );
  const el = els[h.nth] ?? els[0];
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  el.animate?.([{ backgroundColor: "var(--accent-soft)" }, { backgroundColor: "transparent" }], { duration: 1200, easing: "ease-out" });
}

export function Outline({ path, onPick }: { path: string; onPick?: () => void }) {
  const content = useVault((s) => s.notes[path]?.content ?? "");
  const heads = useMemo(() => headingsOf(content), [content]);
  if (!heads.length) return null;
  const min = Math.min(...heads.map((h) => h.level));
  return (
    <nav className="outline" aria-label="Outline">
      {heads.map((h, i) => (
        <button
          key={i}
          className="outline-row"
          data-level={h.level - min}
          style={{ paddingLeft: 8 + (h.level - min) * 14 }}
          onClick={() => {
            onPick?.();
            // Let a closing sheet get out of the way before scrolling.
            setTimeout(() => scrollToHeading(h), onPick ? 280 : 0);
          }}
        >
          {h.text}
        </button>
      ))}
    </nav>
  );
}
