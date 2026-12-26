import { memo, useMemo, useState, type FocusEvent, type PointerEvent } from "react";
import { MdCheck, MdMoreVert } from "react-icons/md";
import type { Content } from "../../domain/types";
import { sharpPoster } from "../../lib/imageSize";
import { useCardMenu } from "../../state/cardMenu";
import { useCardTarget } from "../../state/cardTarget";
import { sectionWithWatched, useWatchedIds } from "../../state/hooks";
import { stashDetailPreview } from "../../state/pendingDetail";
import { useTitleDetails } from "../../state/titleLogo";
import { metahub, Picture } from "./HomePanel";
import { Shimmer } from "./Skeletons";
import { Surface } from "./Surface";

/* A wall of landscape pictures, each with its title's logo: Search's results, and "More like this" on a title's page (wider than a phone). */

export const nameOf = (content: Content) => `${content.title}${content.year ? ` (${content.year})` : ""}`;

/** A heading and its landscape pictures, three across (two on a tablet). */
export function WideTiles({ title, items, active, onActive }: { title: string; items: Content[]; active: string | null; onActive: (id: string | null) => void }) {
  const watched = useWatchedIds();
  const marked = useMemo(() => sectionWithWatched({ id: "tiles", title, items, style: "STANDARD" }, watched).items, [title, items, watched]); // pointing at one must not redraw the rest
  return (
    <section aria-label={title}>
      <h2 className="stiles__title">{title}</h2>
      <div className="stiles" role="list">
        {marked.map((content) => (
          <div role="listitem" key={content.id} style={{ display: "contents" }}>
            <WideTile content={content} active={active === content.id} onActive={onActive} />
          </div>
        ))}
      </div>
    </section>
  );
}

const WideTile = memo(function WideTile({ content, active, onActive }: { content: Content; active: boolean; onActive: (id: string | null) => void }) {
  const openMenu = useCardMenu((s) => s.open);
  const target = useCardTarget(content, false);
  const [seen, setSeen] = useState(false);
  if (active && !seen) setSeen(true);
  const details = useTitleDetails(content, seen);
  // an addon without a landscape picture sends the poster in its place: anything wide is better than that
  const own = content.backdropUrl !== content.posterUrl ? content.backdropUrl : null;
  const rating = content.rating ?? details?.rating;
  const facts = [content.type === "TV_SHOW" ? "TV Show" : "Movie", content.year ?? details?.year, rating != null ? `★ ${rating.toFixed(1)}` : null].filter(Boolean);
  // a real movement of the mouse only: the page scrolling a picture under a resting mouse does not count
  const onPointerMove = (event: PointerEvent) => event.pointerType === "mouse" && (event.movementX || event.movementY) && !active && onActive(content.id);
  const onFocus = (event: FocusEvent) => event.target.matches(".card__surface:focus-visible") && onActive(content.id);
  return (
    <div className="card stile" data-active={active || undefined} onPointerMove={onPointerMove} onPointerLeave={() => onActive(null)} onFocus={onFocus} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onActive(null)}>
      <Surface to={target} className="card__surface" onClick={() => stashDetailPreview(content)} onLongPress={(element) => openMenu(content, element)} ariaLabel={`${nameOf(content)}${content.watched ? ", watched" : ""}`} dataAttrs={{ contentId: content.id }}>
        <Picture
          className="card__img"
          lazy
          sources={[own, metahub("background", content.id), details?.backdropUrl]}
          fallback={<Picture className="card__img stile__poster" lazy sources={[sharpPoster(content.posterUrl), content.posterUrl]} fallback={<span className="stile__blank" />} />}
        />
        <div className="stile__scrim" />
        <div className="stile__text">
          <Picture className="stile__logo" lazy sources={[content.logoUrl, metahub("logo", content.id), details?.logoUrl]} fallback={<span className="stile__name clamp-2">{content.title}</span>} />
          <p className="stile__facts">
            {facts.map((part) => (
              <span key={part}>{part}</span>
            ))}
          </p>
        </div>
        {content.watched ? (
          <span className="card__watched" aria-hidden="true">
            <MdCheck />
          </span>
        ) : null}
      </Surface>
      <button type="button" className="card__more" aria-label={`More options for ${content.title}`} aria-haspopup="dialog" onClick={(event) => openMenu(content, event.currentTarget)}>
        <MdMoreVert aria-hidden="true" />
      </button>
    </div>
  );
});

/** With a `title`, the heading is there already and only the pictures are waited for. */
export const WideTilesSkeleton = ({ title }: { title?: string }) => {
  const boxes = (
    <div className={title ? "stiles" : "stiles stiles--loading"} aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => (
        <Shimmer key={i} style={{ aspectRatio: "16 / 9" }} />
      ))}
    </div>
  );
  if (!title) return boxes;
  return (
    <section aria-label={title} aria-busy="true">
      <h2 className="stiles__title">{title}</h2>
      {boxes}
    </section>
  );
};
