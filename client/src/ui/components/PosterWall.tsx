import { memo, useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { MdCheck, MdMoreVert } from "react-icons/md";
import type { Content } from "../../domain/types";
import { pluralize } from "../../lib/format";
import { sharpPoster } from "../../lib/imageSize";
import { useCardMenu } from "../../state/cardMenu";
import { useCardTarget } from "../../state/cardTarget";
import { stashDetailPreview } from "../../state/pendingDetail";
import { useTitleDetails } from "../../state/titleLogo";
import { length, metahub, Picture } from "./HomePanel";
import { Shimmer } from "./Skeletons";
import { Surface } from "./Surface";

/** How long the mouse rests on a poster before the rest of its details are fetched, so that crossing the page fetches nothing. */
const REST_MS = 180;
/** And before the page starts to take on its colours: only once the mouse has settled and the page is not being scrolled, or the background would flicker through every title on the way. */
const SETTLE_MS = 600;

/** Tells `onSettle` what has been pointed at for a while; the function it returns is told what the mouse or keyboard focus is on, null for nothing. */
export function useSettle<T>(onSettle?: (pointed: T) => void) {
  const pointed = useRef<T | null>(null);
  const settle = useRef<number | null>(null);
  const wait = useCallback(() => {
    if (settle.current !== null) window.clearTimeout(settle.current);
    settle.current = pointed.current ? window.setTimeout(() => pointed.current && onSettle?.(pointed.current), SETTLE_MS) : null;
  }, [onSettle]);
  useEffect(() => {
    const onScroll = () => pointed.current && wait(); // it starts again: posters pass under a resting mouse
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (settle.current !== null) window.clearTimeout(settle.current);
    };
  }, [wait]);
  return useCallback(
    (now: T | null) => {
      pointed.current = now;
      wait();
    },
    [wait],
  );
}

/**
 * Movies, TV Shows and My List on anything wider than a phone: a wall of large posters. Pointing at one, or moving keyboard focus to it, only lifts it a little and shows its name
 * and facts at its foot (all in the CSS): it covers none of the others and none of them moves. `onSettle` tells which one has been pointed at for a while.
 */
export function PosterWall({ items, onLoadMore, onSettle, more = false }: { items: Content[]; onLoadMore?: () => void; onSettle?: (content: Content) => void; /** More titles are still to come: grey posters follow the last one, so the page can be scrolled ahead of them. */ more?: boolean }) {
  const onPoint = useSettle(onSettle);

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !onLoadMore) return undefined;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onLoadMore(), { rootMargin: "1200px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [onLoadMore, items.length, more]);
  return (
    <>
      <div className="grid wall" role="list">
        {items.map((content) => (
          <div role="listitem" key={content.id} style={{ display: "contents" }}>
            <WallPoster content={content} onPoint={onPoint} />
          </div>
        ))}
        {/* the first one is the trigger, so the next page starts loading as it comes near */}
        {more ? Array.from({ length: 12 }, (_, i) => <div key={`more${i}`} ref={i === 0 ? sentinel : undefined} aria-hidden="true"><Shimmer width="100%" radius="calc(12 * var(--dp))" style={{ aspectRatio: "2 / 3" }} /></div>) : null}
      </div>
      <div ref={more ? undefined : sentinel} style={{ height: 1 }} aria-hidden="true" />
      <div style={{ height: "calc(48 * var(--dp))" }} />
    </>
  );
}

const WallPoster = memo(function WallPoster({ content, onPoint }: { content: Content; onPoint: (content: Content | null) => void }) {
  const openMenu = useCardMenu((s) => s.open);
  const target = useCardTarget(content, false);
  // a catalogue often leaves out the length, or the number of seasons
  const [rested, setRested] = useState(false);
  const details = useTitleDetails(content, rested);
  const timer = useRef<number | null>(null);
  const cancel = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);
  const enter = () => {
    onPoint(content);
    cancel();
    timer.current = window.setTimeout(() => setRested(true), REST_MS);
  };
  const leave = () => {
    onPoint(null);
    cancel();
  };
  const onPointerEnter = (event: PointerEvent<HTMLDivElement>) => event.pointerType === "mouse" && enter();

  const isShow = content.type === "TV_SHOW";
  const seasons = (details?.seasons.length ? details.seasons : content.seasons).filter((s) => s.seasonNumber > 0).length;
  const runtime = content.runtimeMinutes ?? details?.runtimeMinutes;
  const rating = content.rating ?? details?.rating;
  const facts = [(content.genres[0] ?? details?.genres[0])?.name, content.year ?? details?.year, isShow ? (seasons ? pluralize(seasons, "Season") : null) : runtime ? length(runtime) : null].filter(Boolean);

  return (
    <div className="card" onPointerEnter={onPointerEnter} onPointerLeave={leave} onFocus={(event) => event.target.matches(".card__surface:focus-visible") && enter()} onBlur={leave}>
      <Surface
        to={target}
        className="card__surface"
        onClick={() => stashDetailPreview(content)}
        onLongPress={(element) => openMenu(content, element)}
        ariaLabel={`${content.title}${content.year ? ` (${content.year})` : ""}${content.watched ? ", watched" : ""}`}
        dataAttrs={{ contentId: content.id }}
      >
        <Picture className="card__img" lazy sources={[sharpPoster(content.posterUrl), content.posterUrl, metahub("poster", content.id), content.backdropUrl]} fallback={<div className="card__placeholder">{content.title}</div>} />
        {content.watched ? (
          <span className="card__watched" aria-hidden="true">
            <MdCheck />
          </span>
        ) : null}
        <div className="wall__info">
          <div className="card__title clamp-2">{content.title}</div>
          <div className="wall__facts">{facts.join(" • ")}</div>
          {/* its line is kept free until it is known that there is none */}
          {rating != null || !details ? <div className="wall__facts">{rating != null ? `⭐ ${rating.toFixed(1)} on IMDb` : null}</div> : null}
        </div>
      </Surface>
      <button type="button" className="card__more" aria-label={`More options for ${content.title}`} aria-haspopup="dialog" onClick={(event) => openMenu(content, event.currentTarget)}>
        <MdMoreVert aria-hidden="true" />
      </button>
    </div>
  );
});

export function PosterWallSkeleton() {
  return (
    <div className="grid wall" aria-busy="true" aria-label="Loading">
      {Array.from({ length: 12 }, (_, i) => (
        <Shimmer key={i} width="100%" style={{ aspectRatio: "2 / 3" }} />
      ))}
    </div>
  );
}
