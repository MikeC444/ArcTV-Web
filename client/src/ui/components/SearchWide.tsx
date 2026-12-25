import { memo, useMemo, useState, type FocusEvent, type PointerEvent } from "react";
import { MdCheck, MdClose, MdHistory, MdMoreVert, MdVolumeOff, MdVolumeUp } from "react-icons/md";
import { Link } from "react-router-dom";
import { streamingServiceById } from "../../domain/streamingServices";
import type { Content } from "../../domain/types";
import { sharpPoster } from "../../lib/imageSize";
import { routes } from "../../lib/routes";
import { useCardMenu } from "../../state/cardMenu";
import { useCardTarget } from "../../state/cardTarget";
import { CONTINUE_WATCHING_ROW_ID, useHome } from "../../state/homeData";
import { sectionWithWatched, useVisibleStreamingServices, useWatchedIds } from "../../state/hooks";
import { stashDetailPreview } from "../../state/pendingDetail";
import { useRecentSearches } from "../../state/recentSearches";
import { useTitleDetails } from "../../state/titleLogo";
import { metahub, Picture } from "./HomePanel";
import { PanelTrailer, usePanelTrailer } from "./PanelTrailer";
import { Shimmer } from "./Skeletons";
import { Surface } from "./Surface";

/* The Search page on anything wider than a phone: the field with a list of names under it at the left, a wall of landscape pictures at the right. */

const NAMES = 10;
const RECENTS = 5;
const IDEAS = 24;

const nameOf = (content: Content) => `${content.title}${content.year ? ` (${content.year})` : ""}`;

/** The names of the first results. Pointing at one lights up its picture, and the other way round. */
export function SearchNames({ items, active, onActive }: { items: Content[]; active: string | null; onActive: (id: string | null) => void }) {
  const names = items.slice(0, NAMES);
  return (
    <ul className="snames" aria-label="Matching titles">
      {names.map((content) => (
        <li key={content.id}>
          <SearchName content={content} showYear={names.some((other) => other !== content && other.title.toLowerCase() === content.title.toLowerCase())} active={active === content.id} onActive={onActive} />
        </li>
      ))}
    </ul>
  );
}

function SearchName({ content, showYear, active, onActive }: { content: Content; showYear: boolean; active: boolean; onActive: (id: string | null) => void }) {
  const target = useCardTarget(content, false);
  if (!target) return null;
  return (
    <Link className="snames__item" to={target} data-active={active || undefined} aria-label={nameOf(content)} onClick={() => stashDetailPreview(content)} onPointerEnter={() => onActive(content.id)} onPointerLeave={() => onActive(null)} onFocus={(e) => e.target.matches(":focus-visible") && onActive(content.id)} onBlur={() => onActive(null)}>
      <span className="ellipsis">{content.title}</span>
      {showYear && content.year ? <small>{content.year}</small> : null}
    </Link>
  );
}

/** Before anything is typed: the last searches, then the streaming services an addon has titles for. */
export function SearchStart({ onSearch }: { onSearch: (term: string) => void }) {
  const recents = useRecentSearches((s) => s.items);
  const services = useVisibleStreamingServices();
  return (
    <>
      {recents.length ? (
        <section aria-labelledby="recent-title">
          <div className="snames__head">
            <h2 id="recent-title">Recent</h2>
            <button type="button" aria-label="Clear recent searches" onClick={() => useRecentSearches.getState().clear()}>Clear</button>
          </div>
          <ul className="snames">
            {recents.slice(0, RECENTS).map((term) => (
              <li key={term} className="snames__recent">
                <button type="button" className="snames__item" onClick={() => onSearch(term)}>
                  <MdHistory aria-hidden="true" />
                  <span className="ellipsis">{term}</span>
                </button>
                <button type="button" className="snames__remove" aria-label={`Remove ${term} from recent searches`} onClick={() => useRecentSearches.getState().remove(term)}>
                  <MdClose aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {services.length ? (
        <section aria-labelledby="browse-title">
          <div className="snames__head">
            <h2 id="browse-title">Browse</h2>
          </div>
          <ul className="snames">
            {services.map((id) => (
              <li key={id}>
                <Link className="snames__item" to={routes.streaming(id)} aria-label={`${streamingServiceById(id)?.name ?? id} titles`}>
                  <span className="ellipsis">{streamingServiceById(id)?.name ?? id}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** A heading and its landscape pictures, three across (two on a tablet). */
export function SearchTiles({ title, items, active, onActive }: { title: string; items: Content[]; active: string | null; onActive: (id: string | null) => void }) {
  const watched = useWatchedIds();
  const marked = useMemo(() => sectionWithWatched({ id: "search", title, items, style: "STANDARD" }, watched).items, [title, items, watched]); // pointing at one must not redraw the rest
  return (
    <section aria-label={title}>
      <h2 className="stiles__title">{title}</h2>
      <div className="stiles" role="list">
        {marked.map((content) => (
          <div role="listitem" key={content.id} style={{ display: "contents" }}>
            <SearchTile content={content} active={active === content.id} onActive={onActive} />
          </div>
        ))}
      </div>
    </section>
  );
}

const SearchTile = memo(function SearchTile({ content, active, onActive }: { content: Content; active: boolean; onActive: (id: string | null) => void }) {
  const openMenu = useCardMenu((s) => s.open);
  const target = useCardTarget(content, false);
  const [seen, setSeen] = useState(false);
  if (active && !seen) setSeen(true);
  const details = useTitleDetails(content, seen);
  const { trailers, playing, setPlaying, sound, setSound } = usePanelTrailer(content, active, details);
  // an addon without a landscape picture sends the poster in its place: anything wide is better than that
  const own = content.backdropUrl !== content.posterUrl ? content.backdropUrl : null;
  const rating = content.rating ?? details?.rating;
  const facts = [content.type === "TV_SHOW" ? "TV Show" : "Movie", content.year ?? details?.year, rating != null ? `★ ${rating.toFixed(1)}` : null].filter(Boolean);
  // a real movement of the mouse only: the page scrolling a picture under a resting mouse does not count
  const onPointerMove = (event: PointerEvent) => event.pointerType === "mouse" && (event.movementX || event.movementY) && !active && onActive(content.id);
  const onFocus = (event: FocusEvent) => event.target.matches(".card__surface:focus-visible") && onActive(content.id);
  return (
    <div className="card stile" data-active={active || undefined} data-playing={(active && playing) || undefined} onPointerMove={onPointerMove} onPointerLeave={() => onActive(null)} onFocus={onFocus} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onActive(null)}>
      <Surface to={target} className="card__surface" onClick={() => stashDetailPreview(content)} onLongPress={() => openMenu(content)} ariaLabel={`${nameOf(content)}${content.watched ? ", watched" : ""}`} dataAttrs={{ contentId: content.id }}>
        <Picture
          className="card__img"
          lazy
          sources={[own, metahub("background", content.id), details?.backdropUrl]}
          fallback={<Picture className="card__img stile__poster" lazy sources={[sharpPoster(content.posterUrl), content.posterUrl]} fallback={<span className="stile__blank" />} />}
        />
        {trailers.length ? <PanelTrailer ids={trailers} onPlaying={setPlaying} /> : null}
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
      {active && playing ? (
        <button type="button" className="panel__sound" data-spatial="skip" aria-label={sound ? "Turn the trailer's sound off" : "Turn the trailer's sound on"} title={sound ? "Sound off" : "Sound on"} onClick={() => setSound(!sound)}>
          {sound ? <MdVolumeUp aria-hidden="true" /> : <MdVolumeOff aria-hidden="true" />}
        </button>
      ) : null}
      <button type="button" className="card__more" aria-label={`More options for ${content.title}`} aria-haspopup="dialog" onClick={() => openMenu(content)}>
        <MdMoreVert aria-hidden="true" />
      </button>
    </div>
  );
});

/** What there is to look at before anything is typed, or when nothing was found: Home's Popular row (its first one if there is none by that name). */
export function SearchIdeas(props: { active: string | null; onActive: (id: string | null) => void }) {
  const { state } = useHome();
  const row = useMemo(() => {
    const rows = state.kind === "success" ? state.sections.filter((s) => s.id !== CONTINUE_WATCHING_ROW_ID && s.items.length > 0) : [];
    return rows.find((s) => /^popular\b/i.test(s.title)) ?? rows[0];
  }, [state]);
  const items = useMemo(() => row?.items.slice(0, IDEAS) ?? [], [row]);
  if (!row) return state.kind === "loading" ? <SearchTilesSkeleton /> : null;
  return <SearchTiles title={/^popular$/i.test(row.title) ? "Popular right now" : row.title} items={items} {...props} />;
}

export const SearchTilesSkeleton = () => (
  <div className="stiles stiles--loading" aria-hidden="true">
    {Array.from({ length: 9 }, (_, i) => (
      <Shimmer key={i} style={{ aspectRatio: "16 / 9" }} />
    ))}
  </div>
);
