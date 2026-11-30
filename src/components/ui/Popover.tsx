import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { play } from "../../lib/skins/registry";

type Placement = "bottom-start" | "bottom-end" | "right-start";

/**
 * A menu anchored to the element that opened it. It grows out of its trigger
 * (transform-origin follows the anchor), flips above when there is no room
 * below, and closes on Escape or a click outside.
 */
export function Popover({
  anchor,
  onClose,
  children,
  placement = "bottom-start",
  offset = 6,
}: {
  anchor: HTMLElement | DOMRect;
  onClose: () => void;
  children: ReactNode;
  placement?: Placement;
  offset?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; origin: string } | null>(null);
  const closing = useRef(false);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    const el = ref.current?.firstElementChild as HTMLElement | null;
    void play("menuOut", el).then(onClose);
  };

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const a = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : anchor;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let x = placement === "bottom-end" ? a.right - w : placement === "right-start" ? a.right + offset : a.left;
    let y = placement === "right-start" ? a.top : a.bottom + offset;
    let originY = "top";
    if (y + h > vh - 8) {
      y = placement === "right-start" ? Math.max(8, vh - h - 8) : a.top - offset - h;
      originY = "bottom";
    }
    x = Math.min(Math.max(8, x), vw - w - 8);
    y = Math.max(8, y);
    const originX = placement === "bottom-end" ? "right" : "left";
    setPos({ x, y, origin: `${originY} ${originX}` });
  }, [anchor, placement, offset]);

  useLayoutEffect(() => {
    if (pos) void play("menuIn", ref.current?.firstElementChild as HTMLElement | null);
  }, [pos !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t)) return;
      if (anchor instanceof HTMLElement && anchor.contains(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }); // eslint-disable-line react-hooks/exhaustive-deps

  return createPortal(
    <div
      ref={ref}
      style={{
        position: "fixed",
        left: pos?.x ?? -9999,
        top: pos?.y ?? -9999,
        zIndex: 70,
        transformOrigin: pos?.origin,
      }}
      onMouseDown={(e) => {
        // Keep editor focus/selection while clicking menu items.
        if (!(e.target as HTMLElement).closest("input,textarea")) e.preventDefault();
      }}
    >
      <div style={{ transformOrigin: pos?.origin }}>{children}</div>
    </div>,
    document.body,
  );
}
