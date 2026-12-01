import { CaretLeft } from "@phosphor-icons/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNav } from "./NavStack";

/**
 * An iOS screen: a translucent navigation bar over scrolling content, with a
 * large title that collapses into the bar as it scrolls underneath. The bar's
 * material only appears once content is actually under it (scroll edge
 * effect), and the collapse is driven by an IntersectionObserver rather than
 * scroll listeners.
 */
export function Screen({
  title,
  backLabel,
  largeTitle = true,
  left,
  right,
  toolbar,
  children,
  scrollRef,
  className = "",
  collapseOn,
}: {
  title: string;
  backLabel: string | null;
  largeTitle?: boolean;
  /** Leading control when there's no back button (Today's vault switcher). */
  left?: ReactNode;
  right?: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  className?: string;
  /** Without a large title: show the bar title once this element scrolls under the bar. */
  collapseOn?: string;
}) {
  const nav = useNav();
  const ownScroll = useRef<HTMLDivElement>(null);
  const scroller = scrollRef ?? ownScroll;
  const sentinel = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(!largeTitle && !collapseOn);
  const [scrolled, setScrolled] = useState(false);
  const topSentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    // Title collapse: the large title (or the page's own title) slides under the bar.
    const titleIO = new IntersectionObserver(
      ([e]) => setCompact(!e.isIntersecting),
      { root, rootMargin: "-52px 0px 0px 0px", threshold: 0 },
    );
    const titleEl = largeTitle ? sentinel.current : collapseOn ? root.querySelector(collapseOn) : null;
    if (titleEl) titleIO.observe(titleEl);
    // Scroll edge: the bar gets its material only once content is beneath it.
    const edgeIO = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting), {
      root,
      rootMargin: "-40px 0px 0px 0px",
      threshold: 0,
    });
    if (topSentinel.current) edgeIO.observe(topSentinel.current);
    return () => {
      titleIO.disconnect();
      edgeIO.disconnect();
    };
  }, [largeTitle, scroller, collapseOn]);

  return (
    <section className={`m-screen ${className}`} data-compact={compact} data-scrolled={scrolled}>
      <header className="m-navbar">
        <div className="m-nav-left">
          {backLabel !== null ? (
            <button className="m-back m-glass" onClick={() => nav.pop()} aria-label={`Back to ${backLabel}`}>
              <CaretLeft size={20} weight="bold" />
            </button>
          ) : (
            left
          )}
        </div>
        <div className="m-nav-title" aria-hidden={!compact}>
          {title}
        </div>
        <div className="m-nav-right">{right}</div>
      </header>
      <div className="m-scroll" ref={scroller}>
        <div ref={topSentinel} className="m-sentinel" />
        {largeTitle && (
          <h1 className="m-large-title" data-scramble>
            {title}
          </h1>
        )}
        <div ref={sentinel} className="m-sentinel" />
        {children}
      </div>
      {toolbar && <footer className="m-toolbar">{toolbar}</footer>}
    </section>
  );
}
