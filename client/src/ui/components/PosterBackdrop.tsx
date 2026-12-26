import { useEffect, useMemo, useState } from "react";
import { withoutBlocked } from "../../domain/blockedGenres";
import { useProviders } from "../../domain/registry";
import type { Content, HomeSection } from "../../domain/types";
import { useWideScreen } from "../../lib/useWideLayout";
import { useBlockedSet } from "../../state/blockedGenres";

/** Columns of posters: as many as a wide window needs, and fewer on a phone, which would never show the rest. */
const COLUMNS = 9;
const PHONE_COLUMNS = 5;
const ROWS = 5;
/** Enough to fill the wall even when some are blocked or have no poster. */
const WANTED = COLUMNS * ROWS * 2;

/** The titles on the wall, kept while the app is open: the same ones stay up through every step of signing in. */
let kept: Content[] = [];

/** One title from each row in turn, each title once. */
export function mixTitles(sections: readonly HomeSection[], count: number): Content[] {
  const seen = new Set<string>();
  const out: Content[] = [];
  const longest = Math.max(0, ...sections.map((s) => s.items.length));
  for (let i = 0; i < longest && out.length < count; i++) {
    for (const { items } of sections) {
      const title = items[i];
      if (!title?.posterUrl || seen.has(title.id) || out.length >= count) continue;
      seen.add(title.id);
      out.push(title);
    }
  }
  return out;
}

/** A tilted wall of the posters that are on Home right now, dimmed, behind the sign-in pages. Decoration: without it the pages are plain dark. */
export function PosterBackdrop() {
  const provider = useProviders((s) => s.providers[0]);
  const blocked = useBlockedSet();
  const columns = useWideScreen() ? COLUMNS : PHONE_COLUMNS;
  const [titles, setTitles] = useState(kept);
  useEffect(() => {
    if (!provider || kept.length > 0) return undefined;
    let live = true;
    void (async () => {
      const sections: HomeSection[] = [];
      try {
        for await (const batch of provider.getHomeSections()) {
          if (!live) return;
          sections.push(...batch);
          if (sections.reduce((n, s) => n + s.items.length, 0) >= WANTED * 2) break;
        }
      } catch {
        // whatever arrived is used
      }
      if (!live) return;
      kept = mixTitles(sections, WANTED);
      setTitles(kept);
    })();
    return () => {
      live = false;
    };
  }, [provider]);
  const shown = useMemo(() => withoutBlocked(titles, blocked).slice(0, COLUMNS * ROWS), [titles, blocked]);
  return (
    <div className="authwall" aria-hidden="true">
      <div className="authwall__posters">
        {Array.from({ length: columns }, (_, column) => (
          <div key={column} className="authwall__column">
            {Array.from({ length: ROWS }, (_, row) => {
              const url = shown[row * columns + column]?.posterUrl;
              return (
                <span key={row} className="authwall__tile">
                  {url ? <img key={url} src={url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onLoad={(e) => (e.currentTarget.dataset.loaded = "true")} /> : null}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
