// Find in page (⌘F). Matches are painted with the CSS Custom Highlight API,
// so the editor's text, selection and undo history are never touched.
import { CaretDown, CaretUp, MagnifyingGlass, X } from "@phosphor-icons/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import { play } from "../lib/skins/registry";

export const useFind = create<{ open: boolean; seq: number }>(() => ({ open: false, seq: 0 }));
/** Open the find bar, or focus it again if it is already open. */
export const openFind = () => useFind.setState((s) => ({ open: true, seq: s.seq + 1 }));

type HighlightRegistry = { set(name: string, h: unknown): void; delete(name: string): void };
const registry = (): HighlightRegistry | null => (CSS as unknown as { highlights?: HighlightRegistry }).highlights ?? null;
const HighlightCtor = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;

function findRanges(root: Element, query: string): Range[] {
  const q = query.toLowerCase();
  if (!q) return [];
  const out: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      (n.parentElement?.closest(".page-title, .bn-inline-content, .prop-value, .callout-title, td, th") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? "").toLowerCase();
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) {
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + q.length);
      out.push(r);
    }
  }
  return out;
}

export function FindBar({ root }: { root: React.RefObject<HTMLElement | null> }) {
  const open = useFind((s) => s.open);
  const seq = useFind((s) => s.seq);
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const [count, setCount] = useState(0);
  const ranges = useRef<Range[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLDivElement>(null);

  const paint = useCallback(
    (scroll: boolean, at = index) => {
      const reg = registry();
      const el = root.current;
      if (!el) return;
      ranges.current = findRanges(el, q);
      setCount(ranges.current.length);
      const i = ranges.current.length ? ((at % ranges.current.length) + ranges.current.length) % ranges.current.length : 0;
      if (reg && HighlightCtor) {
        reg.set("find", new HighlightCtor(...ranges.current));
        const cur = ranges.current[i];
        if (cur) reg.set("find-current", new HighlightCtor(cur));
        else reg.delete("find-current");
      }
      const cur = ranges.current[i];
      if (scroll && cur) {
        const scroller = el.closest(".scroller, .m-scroll");
        const r = cur.getBoundingClientRect();
        if (scroller) {
          const s = scroller.getBoundingClientRect();
          if (r.top < s.top + 70 || r.bottom > s.bottom - 40) scroller.scrollBy({ top: r.top - s.top - s.height / 3, behavior: "smooth" });
        }
      }
    },
    [q, index, root],
  );

  useLayoutEffect(() => {
    if (!open) return;
    input.current?.focus();
    input.current?.select();
    if (bar.current && seq === 1) void play("menuIn", bar.current);
  }, [open, seq]);

  // Repaint as you type and as the page changes underneath.
  useEffect(() => {
    if (!open) return;
    paint(true);
    const el = root.current;
    if (!el) return;
    let raf = 0;
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => paint(false));
    });
    mo.observe(el, { subtree: true, childList: true, characterData: true });
    return () => {
      mo.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [open, q, paint, root]);

  const close = () => {
    registry()?.delete("find");
    registry()?.delete("find-current");
    useFind.setState({ open: false, seq: 0 });
  };
  useEffect(() => () => close(), []);

  const step = (d: number) => {
    const next = index + d;
    setIndex(next);
    paint(true, next);
  };

  if (!open) return null;
  const shown = count ? (((index % count) + count) % count) + 1 : 0;
  return (
    <div className="find-bar" ref={bar} role="search">
      <MagnifyingGlass size={15} />
      <input
        ref={input}
        value={q}
        placeholder="Find in page"
        aria-label="Find in page"
        onChange={(e) => {
          setQ(e.target.value);
          setIndex(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.preventDefault(), step(e.shiftKey ? -1 : 1));
          if (e.key === "Escape") (e.preventDefault(), close());
        }}
      />
      <span className="find-count" aria-live="polite">
        {q ? (count ? `${shown} of ${count}` : "No matches") : ""}
      </span>
      <button className="icon-btn sm" aria-label="Previous match" disabled={!count} onClick={() => step(-1)}>
        <CaretUp size={14} />
      </button>
      <button className="icon-btn sm" aria-label="Next match" disabled={!count} onClick={() => step(1)}>
        <CaretDown size={14} />
      </button>
      <button className="icon-btn sm" aria-label="Close find" onClick={close}>
        <X size={14} />
      </button>
    </div>
  );
}
