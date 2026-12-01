import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { splitFrontmatter } from "../lib/markdown/note";
import { useVault } from "../lib/vault/store";

/** Focus mode: just the page. */
export const useFocusMode = create<{ on: boolean }>(() => ({ on: false }));
export const toggleFocus = () => useFocusMode.setState((s) => ({ on: !s.on }));

const words = (text: string) => (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;

/** Words in a note's text, without frontmatter, link targets or Markdown symbols. */
export function countWords(content: string) {
  const body = splitFrontmatter(content)
    .body.replace(/```[\s\S]*?```/g, " ")
    .replace(/%%[\s\S]*?%%/g, " ")
    .replace(/!\[\[[^\]]*\]\]/g, " ")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^>\s*\[![\w-]+\][+-]?/gm, " ");
  return words(body);
}

/** Word count in the corner of the page; counts the selection while there is one. */
export function PageStats({ path }: { path: string }) {
  const content = useVault((s) => s.notes[path]?.content ?? "");
  const total = useMemo(() => countWords(content), [content]);
  const [selected, setSelected] = useState(0);
  useEffect(() => {
    const on = () => {
      const sel = window.getSelection();
      const inEditor = sel && !sel.isCollapsed && sel.anchorNode?.parentElement?.closest(".note-editor");
      setSelected(inEditor ? words(sel.toString()) : 0);
    };
    document.addEventListener("selectionchange", on);
    return () => document.removeEventListener("selectionchange", on);
  }, []);
  const minutes = Math.max(1, Math.round(total / 230));
  return (
    <div className="page-stats" aria-live="polite">
      {selected ? `${selected.toLocaleString()} of ${total.toLocaleString()} words` : `${total.toLocaleString()} words · ${minutes} min read`}
    </div>
  );
}
