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

/** How long the mouse rests on a poster before the rest of its details are fetched and the page takes on its colours, so that crossing the page does neither. */
const REST_MS = 180;

/**
 * Movies and TV Shows on anything wider than a phone: a wall of large posters. Pointing at one, or moving keyboard focus to it, only lifts it a little and shows its name
 * and facts at its foot (all in the CSS): it covers none of the others and none of them moves.
 */
export function PosterWall({ items, onLoadMore, onPoint }: { items: Content[]; onLoadMore?: () => void; onPoint: (content: Content) => void }) {
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !onLoadMore) return undefined;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onLoadMore(), { rootMargin: "1200px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [onLoadMore, items.length]);
  return (
    <>
      <div className="grid wall" role="list">
        {items.map((content) => (
          <div role="listitem" key={content.id} style={{ display: "contents" }}>
            <WallPoster content={content} onPoint={onPoint} />
          </div>
        ))}
      </div>
      <div ref={sentinel} style={{ height: 1 }} aria-hidden="true" />
      <div style={{ height: "calc(48 * var(--dp))" }} />
    </>
  );
}

const WallPoster = memo(function WallPoster({ content, onPoint }: { content: Content; onPoint: (content: Content) => void }) {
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
  const later = () => {
    if (timer.current !== null) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setRested(true);
      onPoint(content);
    }, REST_MS);
  };
  const onPointerEnter = (event: PointerEvent<HTMLDivElement>) => event.pointerType === "mouse" && later();

  const isShow = content.type === "TV_SHOW";
  const seasons = (details?.seasons.length ? details.seasons : content.seasons).filter((s) => s.seasonNumber > 0).length;
  const runtime = content.runtimeMinutes ?? details?.runtimeMinutes;
  const rating = content.rating ?? details?.rating;
  const facts = [(content.genres[0] ?? details?.genres[0])?.name, content.year ?? details?.year, isShow ? (seasons ? pluralize(seasons, "Season") : null) : runtime ? length(runtime) : null].filter(Boolean);

  return (
    <div className="card" onPointerEnter={onPointerEnter} onPointerLeave={cancel} onFocus={(event) => event.target.matches(".card__surface:focus-visible") && later()} onBlur={cancel}>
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
