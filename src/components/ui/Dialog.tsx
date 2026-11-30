import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { play } from "../../lib/skins/registry";

/** Modal sheet with a dimming scrim. The background is dimmed to focus the task. */
export function Dialog({
  onClose,
  children,
  className = "",
  label,
}: {
  onClose: () => void;
  children: ReactNode;
  className?: string;
  label: string;
}) {
  const scrim = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closing = useRef(false);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    void play("dialogOut", [scrim.current!, panel.current!]).then(onClose);
  };

  useLayoutEffect(() => {
    void play("dialogIn", [scrim.current!, panel.current!]);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  return createPortal(
    <div
      className="overlay"
      ref={scrim}
      onPointerDown={(e) => {
        if (e.target === scrim.current) close();
      }}
    >
      <div className={`dialog ${className}`} ref={panel} role="dialog" aria-modal="true" aria-label={label}>
        {typeof children === "function" ? null : children}
      </div>
    </div>,
    document.body,
  );
}
