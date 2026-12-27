import { useEffect, useMemo, useRef, useState } from "react";
import { platformName, steadyOrder } from "../../lib/dash";
import { sharpBackdrop, sharpPoster } from "../../lib/imageSize";
import type { WatchCard } from "../../state/admin";
import { useTitleArt } from "../../state/titleArt";

export const personName = (w: Pick<WatchCard, "displayName" | "email">): string => w.displayName ?? w.email;
export const appName = (w: Pick<WatchCard, "platform" | "appVersion">): string => `${platformName(w.platform)}${w.appVersion && w.appVersion !== "web" ? ` ${w.appVersion}` : ""}`;
/** "S1 E5", "Movie", or nothing when it is not known. */
export const whatPart = (w: Pick<WatchCard, "seasonNumber" | "episodeNumber" | "contentType">): string => (w.seasonNumber != null && w.episodeNumber != null ? `S${w.seasonNumber} E${w.episodeNumber}` : w.contentType === "MOVIE" ? "Movie" : "");
/** How far in, 0 to 100; null when it is not known. */
export const watchedPercent = (w: Pick<WatchCard, "positionMs" | "durationMs">): number | null => (w.positionMs != null && w.durationMs != null && w.durationMs > 0 ? Math.min(100, Math.max(0, (w.positionMs / w.durationMs) * 100)) : null);

/** The people watching, in places that hold still between refreshes (see steadyOrder). */
export function useSteadyCards(cards: WatchCard[]): WatchCard[] {
  const before = useRef<string[]>([]);
  const steady = useMemo(() => steadyOrder(before.current, cards), [cards]);
  useEffect(() => {
    before.current = steady.map((c) => c.userId);
  }, [steady]);
  return steady;
}

/** A picture that is swapped for its smaller original when the sharp one can't be loaded, and gone when neither can. */
export function Picture({ sharp, url, className }: { sharp: string | null; url: string | null; className?: string }) {
  const [failed, setFailed] = useState<string[]>([]);
  const src = [sharp, url].find((u) => u && !failed.includes(u));
  return src ? <img key={src} className={className} src={src} alt="" draggable={false} onError={() => setFailed((f) => [...f, src])} /> : null;
}

/** The title's poster (its name in words until, or unless, one is found), a mark while it is playing, and how far in. */
export function WatchPoster({ card }: { card: WatchCard }) {
  const art = useTitleArt(card.title, card.contentType);
  const pct = watchedPercent(card);
  return (
    <span className="dd-poster">
      <span className="dd-poster__name">{card.title ?? "Title not known"}</span>
      <Picture sharp={sharpPoster(art?.poster)} url={art?.poster ?? null} />
      {card.live ? <span className="dd-livetag"><i className="dd-dot" />Live</span> : null}
      {pct != null ? <span className="dd-prog"><i style={{ width: `${pct}%` }} /></span> : null}
    </span>
  );
}

/** The wide picture of a title; nothing when none is found. */
export function TitleBackdrop({ title, contentType, className }: { title: string | null; contentType: string | null; className?: string }) {
  const art = useTitleArt(title, contentType);
  return <Picture className={className} sharp={sharpBackdrop(art?.backdrop)} url={art?.backdrop ?? null} />;
}
