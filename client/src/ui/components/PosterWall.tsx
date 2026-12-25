import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent } from "react";
import type { Content } from "../../domain/types";
import { focusElement } from "../../lib/spatialNav";
import { HomePanel } from "./HomePanel";
import { Shimmer } from "./Skeletons";

/** How many places an open panel takes. */
const OPEN_COLS = 3;
const narrow = () => (typeof window.matchMedia === "function" ? window.matchMedia("(max-width: 1100px)") : null);
const watchNarrow = (onChange: () => void) => {
  const media = narrow();
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
};
const useColumns = () => (useSyncExternalStore(watchNarrow, () => narrow()?.matches ?? false, () => false) ? 4 : 6);

/**
 * Movies and TV Shows on anything wider than a phone: large posters in rows. Each is one of Home's panels: resting the mouse on it, or moving keyboard focus to it, opens
 * it in place, three posters wide. The rest of its row slides aside, past the edge of the page, and comes back when it closes, so no title ever changes places.
 */
export function PosterWall({ items, onLoadMore, onOpen }: { items: Content[]; onLoadMore?: () => void; onOpen: (content: Content) => void }) {
  const cols = useColumns();
  const rows = useMemo(() => Array.from({ length: Math.ceil(items.length / cols) }, (_, i) => items.slice(i * cols, (i + 1) * cols)), [items, cols]);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !onLoadMore) return undefined;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onLoadMore(), { rootMargin: "1200px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [onLoadMore, items.length]);

  // UP and DOWN stay in the same column: going by what is nearest, as elsewhere, an open panel's middle is two columns off
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowDown" ? cols : event.key === "ArrowUp" ? -cols : 0;
    if (!step || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !(event.target as Element).matches(".card__surface")) return;
    const all = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(".card__surface"));
    const from = all.indexOf(event.target as HTMLElement);
    const lastRow = Math.floor((all.length - 1) / cols);
    if (step > 0 && Math.floor(from / cols) === lastRow) return;
    const next = all[Math.min(from + step, all.length - 1)];
    if (from < 0 || from + step < 0 || !next) return;
    event.preventDefault();
    focusElement(next, event.repeat);
  };

  return (
    <>
      <div className="grid wall" role="list" style={{ "--poster-cols": cols } as CSSProperties} onKeyDown={onKeyDown}>
        {rows.map((row, i) => (
          <WallRow key={i} items={row} cols={cols} onOpen={onOpen} />
        ))}
      </div>
      <div ref={sentinel} style={{ height: 1 }} aria-hidden="true" />
      <div style={{ height: "calc(48 * var(--dp))" }} />
    </>
  );
}

const WallRow = memo(
  function WallRow({ items, cols, onOpen }: { items: Content[]; cols: number; onOpen: (content: Content) => void }) {
    const [openId, setOpenId] = useState<string | null>(null);
    const list = useRef(items);
    list.current = items;
    const setOpen = useCallback(
      (id: string, open: boolean) => {
        setOpenId((current) => (open ? id : current === id ? null : current));
        const content = open ? list.current.find((c) => c.id === id) : undefined;
        if (content) onOpen(content);
      },
      [onOpen],
    );
    // one of the last in the row opens to the left: the row moves by as many places as it would stick out
    const at = items.findIndex((c) => c.id === openId);
    const shift = at < 0 ? 0 : Math.max(0, at + OPEN_COLS - cols);
    return (
      <div className="wall__row" role="none" style={{ "--shift": shift } as CSSProperties}>
        {items.map((content) => (
          <div role="listitem" key={content.id} style={{ display: "contents" }}>
            <HomePanel content={content} style="STANDARD" open={openId === content.id} rowOpen={openId !== null} onOpenChange={setOpen} factsInside />
          </div>
        ))}
      </div>
    );
  },
  (a, b) => a.cols === b.cols && a.onOpen === b.onOpen && a.items.length === b.items.length && a.items.every((c, i) => c === b.items[i]),
);

export function PosterWallSkeleton() {
  const cols = useColumns();
  return (
    <div className="wall" style={{ "--poster-cols": cols } as CSSProperties} aria-busy="true" aria-label="Loading">
      {[0, 1].map((row) => (
        <div className="wall__row" key={row} aria-hidden="true">
          {Array.from({ length: cols }, (_, i) => (
            <Shimmer key={i} width="var(--panel-w)" style={{ aspectRatio: "2 / 3", flex: "none" }} />
          ))}
        </div>
      ))}
    </div>
  );
}
