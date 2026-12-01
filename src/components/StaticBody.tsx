// A light, read-only rendering of a page body, shown while the editor is being
// built (phone). Same typography as the editor, so the swap is quiet.
import MarkdownIt from "markdown-it";
import { useMemo } from "react";
import { readableMarkdown } from "../lib/exchange/convert";

const md = new MarkdownIt({ html: false, linkify: false, breaks: false });

export function StaticBody({ body, onWake }: { body: string; onWake: () => void }) {
  const html = useMemo(() => {
    // Callouts: a titled one keeps its title on its own line; an untitled one
    // shows no label (the editor shows just the callout's icon).
    const prepared = body.replace(/^(\s*(?:>\s*)+)\[![\w-]+\][+-]?[ \t]*(.*)$/gm, (_, q: string, title: string) =>
      title.trim() ? `${q}**${title.trim()}**\n${q}` : q,
    );
    // Only about a screenful: the editor takes over a moment later.
    let cut = prepared;
    if (cut.length > 3500) {
      const at = cut.indexOf("\n\n", 3000);
      cut = cut.slice(0, at > 0 ? at : 3500);
    }
    return md.render(readableMarkdown(cut));
  }, [body]);
  return (
    <div
      className="note-editor static-body"
      aria-busy="true"
      onPointerDown={onWake}
      onFocus={onWake}
      tabIndex={-1}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
