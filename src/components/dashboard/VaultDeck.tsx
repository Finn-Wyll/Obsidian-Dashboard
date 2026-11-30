// The vault dashboard deck: every vault as a large card in a carousel.
//
// Motion follows Apple's fluid-interface rules: the deck tracks the finger or
// trackpad 1:1, resists past the ends (rubber-band), projects a flick's
// momentum to pick the card it lands on, and hands the release velocity to an
// interruptible spring. The centred card is highlighted by size, depth and
// colour (a continuous --focus value from 0 to 1 that skins style), and the
// active skin can add its own arrival animation through the deckFocus hook.
import { CoatHanger, FolderOpen, Plus } from "@phosphor-icons/react";
import { animate, utils } from "animejs";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { VaultInfo } from "../../lib/backend";
import { play, prefersReducedMotion, useSkin } from "../../lib/skins/registry";
import type { VaultStats } from "../../lib/vault/store";
import { appleSpring, project, rubberband, tick, VelocityTracker } from "../../mobile/physics";

export type DeckItem = { kind: "vault"; vault: VaultInfo; stats?: VaultStats; last: boolean } | { kind: "new" };

type Params = { spacing: number; tilt: number; twist: number; depth: number; step: number; fade: number; width: number };

function readParams(el: HTMLElement, card: HTMLElement | null): Params {
  const cs = getComputedStyle(el);
  const n = (name: string, fallback: number) => {
    const v = parseFloat(cs.getPropertyValue(name));
    return Number.isFinite(v) ? v : fallback;
  };
  const width = card?.offsetWidth || 320;
  return {
    width,
    spacing: n("--deck-spacing", 0.78) * width,
    tilt: n("--deck-tilt", 0),
    twist: n("--deck-twist", 0),
    depth: n("--deck-depth", 120),
    step: n("--deck-step", 0.1),
    fade: n("--deck-fade", 0.32),
  };
}

const ago = (t: number) => {
  const s = (Date.now() - t) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? "yesterday" : d < 30 ? `${d} days ago` : new Date(t).toLocaleDateString();
};

/** A short stable code from the path, for skins that like serial numbers. */
const code = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0).toString(16).toUpperCase().padStart(8, "0").slice(0, 6);
};

export function VaultDeck({
  items,
  initial,
  onOpen,
  newCard,
  busy,
}: {
  items: DeckItem[];
  initial: number;
  onOpen: (v: VaultInfo) => void;
  /** Content of the "+" card (its buttons). */
  newCard: ReactNode;
  busy?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const cards = useRef<HTMLDivElement[]>([]);
  const pos = useRef({ x: Math.max(0, Math.min(items.length - 1, initial)) });
  const params = useRef<Params | null>(null);
  const [active, setActive] = useState(pos.current.x);
  const activeRef = useRef(active);
  const skinId = useSkin((s) => s.skinId);
  const max = items.length - 1;

  const render = useCallback(() => {
    const p = params.current;
    if (!p) return;
    const x = pos.current.x;
    cards.current.forEach((el, i) => {
      if (!el) return;
      const d = i - x;
      const ad = Math.abs(d);
      const c = Math.max(-2.5, Math.min(2.5, d));
      el.style.transform =
        `translate3d(${d * p.spacing}px,0,${-Math.min(ad, 3) * p.depth}px) ` +
        `rotateY(${-c * p.tilt}deg) rotateZ(${c * p.twist}deg) scale(${1 - Math.min(ad, 2.5) * p.step})`;
      el.style.opacity = String(Math.max(0, 1 - Math.max(0, ad - 0.6) * p.fade));
      el.style.zIndex = String(100 - Math.round(ad * 10));
      el.style.visibility = ad > 3.6 ? "hidden" : "visible";
      el.style.setProperty("--focus", Math.max(0, 1 - ad).toFixed(3));
    });
    const nearest = Math.max(0, Math.min(max, Math.round(x)));
    if (nearest !== activeRef.current) {
      activeRef.current = nearest;
      setActive(nearest);
    }
  }, [max]);

  // Measure (per skin, per size) and lay the cards out.
  useLayoutEffect(() => {
    const measure = () => {
      if (!track.current) return;
      params.current = readParams(track.current, cards.current[0] ?? null);
      render();
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (track.current) ro.observe(track.current);
    return () => ro.disconnect();
  }, [render, skinId, items.length]);

  // The skin greets a card once the deck comes to rest on it, not on every card it passes.
  const greeted = useRef(pos.current.x);
  /** Where the deck is heading, so quick repeated arrow presses keep counting. */
  const targetRef = useRef(pos.current.x);
  const greet = useCallback(() => {
    const i = Math.round(pos.current.x);
    if (i === greeted.current) return;
    greeted.current = i;
    const el = cards.current[i]?.querySelector<HTMLElement>(".deck-card");
    if (el) void play("deckFocus", el);
  }, []);

  /** Spring to a card, from wherever the deck is now, carrying `velocity` (cards/s). */
  const go = useCallback(
    (target: number, velocity = 0, damping = 1) => {
      target = Math.max(0, Math.min(max, target));
      targetRef.current = target;
      utils.remove(pos.current);
      if (prefersReducedMotion()) {
        pos.current.x = target;
        render();
        greet();
        return;
      }
      const dist = target - pos.current.x;
      const rel = Math.abs(dist) > 0.01 && velocity ? Math.max(-40, Math.min(40, velocity / dist)) : 0;
      animate(pos.current, { x: target, ease: appleSpring(0.42, damping, rel), onUpdate: render, onComplete: greet });
    },
    [max, render, greet],
  );

  const open = (i: number) => {
    const it = items[i];
    if (it?.kind === "vault" && !busy) onOpen(it.vault);
  };

  // Keyboard: arrows browse, Return opens.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, textarea, [contenteditable]")) return;
      if (document.querySelector(".dialog, .m-sheet")) return;
      const a = targetRef.current;
      if (e.key === "ArrowRight") go(a + 1);
      else if (e.key === "ArrowLeft") go(a - 1);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(max);
      else if (e.key === "Enter") open(activeRef.current);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Drag (pointer) with momentum.
  const gesture = useRef<{ id: number; x0: number; y0: number; start: number; dragging: boolean; v: VelocityTracker } | null>(null);
  const moved = useRef(false);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("input, button.deck-action, a")) return;
    utils.remove(pos.current); // catch the deck mid-flight
    const v = new VelocityTracker();
    v.add(e.clientX, e.clientY);
    gesture.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, start: pos.current.x, dragging: false, v };
    moved.current = false;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    const p = params.current;
    if (!g || g.id !== e.pointerId || !p) return;
    const dx = e.clientX - g.x0;
    g.v.add(e.clientX, e.clientY);
    if (!g.dragging) {
      // Small hysteresis, and only for horizontal intent.
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - g.y0)) return;
      g.dragging = true;
      moved.current = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    let x = g.start - dx / p.spacing;
    if (x < 0) x = -rubberband(-x * p.spacing, p.width) / p.spacing;
    if (x > max) x = max + rubberband((x - max) * p.spacing, p.width) / p.spacing;
    pos.current.x = x;
    targetRef.current = Math.round(x);
    render();
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    gesture.current = null;
    const p = params.current;
    if (!g || g.id !== e.pointerId || !p) return;
    if (!g.dragging) {
      // A plain click if the deck was at rest: snap any caught motion.
      go(Math.round(pos.current.x));
      return;
    }
    const vx = -g.v.velocity().x / p.spacing; // cards per second
    const projected = pos.current.x + project(-g.v.velocity().x, 0.995) / p.spacing;
    const target = Math.max(0, Math.min(max, Math.round(projected)));
    // A real flick earns a little bounce; a slow drag settles without one.
    go(target, vx, Math.abs(vx) > 1.2 ? 0.82 : 1);
    if (target !== Math.round(g.start)) tick();
  };

  // Trackpad / wheel: scroll the deck directly, settle when the hand lifts.
  const settle = useRef(0);
  const onWheel = (e: React.WheelEvent) => {
    const p = params.current;
    if (!p) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!delta) return;
    utils.remove(pos.current);
    let x = pos.current.x + (e.deltaMode === 1 ? delta * 0.3 : delta / p.spacing);
    if (x < -0.15) x = -0.15;
    if (x > max + 0.15) x = max + 0.15;
    pos.current.x = x;
    render();
    clearTimeout(settle.current);
    settle.current = window.setTimeout(() => go(Math.round(pos.current.x)), 110);
  };

  const onCardClick = (i: number) => {
    if (moved.current) return;
    if (i === activeRef.current) open(i);
    else go(i);
  };

  // Hover: the card tilts toward the pointer, like a physical card under a light.
  const onHover = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || gesture.current?.dragging || prefersReducedMotion()) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--hx", (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
    el.style.setProperty("--hy", (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
  };
  const onLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.style.setProperty("--hx", "0");
    e.currentTarget.style.setProperty("--hy", "0");
  };

  return (
    <div className="deck" data-skin-deck={skinId}>
      <div
        className="deck-track"
        ref={track}
        role="listbox"
        aria-label="Vaults"
        aria-activedescendant={`deck-${active}`}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        {items.map((it, i) => (
          <div
            key={it.kind === "vault" ? it.vault.path : "new"}
            id={`deck-${i}`}
            className="deck-slot"
            role="option"
            aria-selected={i === active}
            ref={(el) => {
              if (el) cards.current[i] = el;
            }}
            onClick={() => onCardClick(i)}
          >
            <div className="deck-tilt" onPointerMove={onHover} onPointerLeave={onLeave}>
              <div
                className="deck-card"
                data-kind={it.kind}
                data-active={i === active}
                data-last={it.kind === "vault" && it.last}
              >
                <span className="deck-door left" aria-hidden />
                <span className="deck-door right" aria-hidden />
                <span className="deck-hanger" aria-hidden>
                  <CoatHanger size={30} weight="bold" />
                </span>
                <span className="deck-shine" aria-hidden />
                {it.kind === "vault" ? <VaultFace item={it} index={i} /> : <div className="deck-new">{newCard}</div>}
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="deck-pager" role="tablist" aria-label="Choose a vault">
        {items.map((it, i) => (
          <button
            key={i}
            role="tab"
            aria-selected={i === active}
            aria-label={it.kind === "vault" ? it.vault.name : "New vault"}
            className="deck-dot"
            data-new={it.kind === "new"}
            onClick={() => go(i)}
          />
        ))}
      </div>
    </div>
  );
}

function VaultFace({ item, index }: { item: Extract<DeckItem, { kind: "vault" }>; index: number }) {
  const { vault, stats, last } = item;
  return (
    <div className="deck-face">
      <div className="deck-top">
        <span className="deck-slotno">SLOT {String(index + 1).padStart(2, "0")}</span>
        <span className="deck-code">ID·{code(vault.path)}</span>
        <span className="deck-mono" aria-hidden>
          {vault.name.slice(0, 1).toUpperCase()}
        </span>
        {last && <span className="deck-badge">Last opened</span>}
      </div>
      <div className="deck-title">
        <div className="deck-name">{vault.name}</div>
        <div className="deck-path" title={vault.path}>
          <bdi>{vault.path}</bdi>
        </div>
      </div>
      <dl className="deck-stats">
        <div>
          <dt>Pages</dt>
          <dd>{stats ? stats.pages : "–"}</dd>
        </div>
        <div>
          <dt>Folders</dt>
          <dd>{stats ? stats.folders : "–"}</dd>
        </div>
        <div>
          <dt>Opened</dt>
          <dd>{stats ? ago(stats.opened) : "never"}</dd>
        </div>
      </dl>
      {stats?.recent.length ? (
        <ul className="deck-recent" aria-label="Recently edited">
          {stats.recent.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : (
        <p className="deck-hint">Open it once and its pages show up here.</p>
      )}
      <div className="deck-cta">
        <span>Open vault</span>
        <kbd>↵</kbd>
      </div>
    </div>
  );
}

export function NewVaultCard({
  creating,
  name,
  setName,
  error,
  onStart,
  onCreate,
  onCancel,
  onOpenFolder,
  canOpenFolder,
  createHint,
}: {
  creating: boolean;
  name: string;
  setName: (s: string) => void;
  error: string;
  onStart: () => void;
  onCreate: () => void;
  onCancel: () => void;
  onOpenFolder: () => void;
  canOpenFolder: boolean;
  createHint: string;
}) {
  if (creating)
    return (
      <form
        className="deck-form"
        onSubmit={(e) => {
          e.preventDefault();
          onCreate();
        }}
      >
        <div className="deck-name">New vault</div>
        <label className="deck-field">
          <span>Name</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onCancel()} />
        </label>
        <p className="deck-hint">{createHint}</p>
        {error && <p className="deck-error">{error}</p>}
        <div className="deck-actions">
          <button type="submit" className="deck-action primary">
            Create
          </button>
          <button type="button" className="deck-action" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    );
  return (
    <div className="deck-new-face">
      <span className="deck-plus" aria-hidden>
        <Plus size={34} weight="bold" />
      </span>
      <div className="deck-name">Add a vault</div>
      <p className="deck-hint">Start a new one, or open a folder you already use in Obsidian.</p>
      <div className="deck-actions">
        <button className="deck-action primary" onClick={onStart}>
          <Plus size={15} weight="bold" /> New vault
        </button>
        <button className="deck-action" onClick={onOpenFolder} disabled={!canOpenFolder}>
          <FolderOpen size={15} /> Open folder…
        </button>
      </div>
    </div>
  );
}
