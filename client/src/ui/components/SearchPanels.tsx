import { useEffect, useState } from "react";
import { MdAdd, MdCheck, MdPlayArrow } from "react-icons/md";
import { useNavigate } from "react-router-dom";
import type { Content } from "../../domain/types";
import { formatRuntime, pluralize } from "../../lib/format";
import { sharpBackdrop } from "../../lib/imageSize";
import { routes } from "../../lib/routes";
import { backdropColor, toCss } from "../../lib/washColor";
import { sectionWithWatched, useAccountAction, useSavedIds, useWatchedIds } from "../../state/hooks";
import { CONTINUE_WATCHING_ROW_ID, useHome } from "../../state/homeData";
import { useMyList } from "../../state/myList";
import { stashDetailPreview } from "../../state/pendingDetail";
import { useTitleDetails } from "../../state/titleLogo";
import { ArcButton, IconButton } from "./Buttons";
import { ContentCard } from "./ContentCard";
import { ContentRow } from "./ContentRow";
import { metahub, Picture } from "./HomePanel";
import { StreamingTiles } from "./StreamingTiles";

/* The Search page on anything wider than a phone, built from Home's pieces: its featured card, its rows of panels that open in place, its service tiles. */

/** The title that fits the search best, on a large card like Home's featured one, always open. */
export function TopResult({ content, onColor }: { content: Content; onColor: (css: string | null) => void }) {
  const navigate = useNavigate();
  const saved = useSavedIds().has(content.id);
  const toggle = useAccountAction(useMyList((s) => s.toggle));
  const details = useTitleDetails(content, true);
  // an addon without a landscape picture sends the poster in its place: anything wide is better than that
  const own = content.backdropUrl !== content.posterUrl ? content.backdropUrl : null;
  const wide = own ?? metahub("background", content.id) ?? details?.backdropUrl ?? null;
  useEffect(() => {
    let live = true;
    if (!wide) onColor(null);
    else void backdropColor(wide).then((c) => live && onColor(c ? toCss(c) : null));
    return () => {
      live = false;
    };
  }, [wide, onColor]);
  useEffect(() => () => onColor(null), [onColor]);

  const rating = content.rating ?? details?.rating;
  const runtime = content.runtimeMinutes ?? details?.runtimeMinutes;
  const seasons = (details?.seasons ?? []).filter((s) => s.seasonNumber > 0).length;
  const facts = [
    content.type === "TV_SHOW" ? "Show" : "Movie",
    (content.genres[0] ?? details?.genres[0])?.name,
    content.year ?? details?.year,
    content.type === "TV_SHOW" ? (seasons ? pluralize(seasons, "Season") : null) : runtime ? formatRuntime(runtime).replace(/^0h /, "") : null,
    content.ageRating ?? details?.ageRating,
  ].filter(Boolean);
  const description = content.description || details?.description;
  const providerId = content.providerId;
  return (
    <section className="hero hero--card topresult" aria-label="Top result">
      <Picture key={content.id} className="topresult__art" sources={[sharpBackdrop(own), own, metahub("background", content.id), details?.backdropUrl, content.posterUrl]} />
      <div className="hero__scrim-x" />
      <div className="hero__scrim-y" />
      <span className="topresult__tag">Top result</span>
      <div className="hero__content">
        <h2 className="hero__title">
          <span className="sr-only">{content.title}</span>
          <Picture key={content.id} className="hero__logo" sources={[content.logoUrl, metahub("logo", content.id), details?.logoUrl]} fallback={<span className="topresult__name hero-shadow clamp-2" aria-hidden="true">{content.title}</span>} />
        </h2>
        <p className="hero__meta hero-shadow">
          {facts.map((part) => (
            <span key={part}>{part}</span>
          ))}
        </p>
        {description ? <p className="hero__desc hero-shadow clamp-2">{description}</p> : null}
        <div className="hero__actions">
          <ArcButton text="Play" icon={<MdPlayArrow />} variant="light" onClick={() => providerId && navigate(routes.sources(providerId, content.type, content.id))} />
          <ArcButton
            text="More Info"
            icon={null}
            className="hero__moreinfo"
            onClick={() => {
              if (!providerId) return;
              stashDetailPreview(content);
              navigate(routes.detail(providerId, content.type, content.id, content.title));
            }}
          />
          <IconButton icon={saved ? <MdCheck /> : <MdAdd />} label={saved ? "Remove from My List" : "Add to My List"} onClick={() => toggle(content)} />
        </div>
      </div>
      {rating != null ? (
        <div className="hero__chips">
          <span className="hero__chip"><span aria-hidden="true">⭐</span> {rating.toFixed(1)} on IMDb</span>
        </div>
      ) : null}
    </section>
  );
}

/** One kind of result as a row of Home's panels; "Show all" lays every match out below each other instead. */
export function ResultRow({ title, items }: { title: string; items: Content[] }) {
  const [all, setAll] = useState(false);
  const section = sectionWithWatched({ id: `search_${title}`, title, items, style: "STANDARD" }, useWatchedIds());
  const extra = (
    <>
      <span className="row__count">{pluralize(items.length, "result")}</span>
      {items.length > 5 ? (
        <button type="button" className="row__all" aria-pressed={all} onClick={() => setAll((on) => !on)} aria-label={all ? `Show ${title} in one row` : `Show all ${title}`}>
          {all ? "Show less" : "Show all"}
        </button>
      ) : null}
    </>
  );
  if (!all) return <ContentRow section={section} panels extra={extra} />;
  return (
    <section className="allresults" aria-label={title}>
      <div className="row__head">
        <h2 className="row__title" style={{ margin: 0 }}>{title}</h2>
        {extra}
      </div>
      <div className="grid" role="list">
        {section.items.map((content) => (
          <div role="listitem" key={content.id} style={{ display: "contents" }}>
            <ContentCard content={content} />
          </div>
        ))}
      </div>
    </section>
  );
}

/** What there is to look at before anything is typed, or when nothing was found: the services, then the first rows of Home. */
export function SearchIdeas() {
  const { state } = useHome();
  const rows = state.kind === "success" ? state.sections.filter((s) => s.id !== CONTINUE_WATCHING_ROW_ID).slice(0, 3) : [];
  return (
    <>
      <StreamingTiles />
      {rows.map((section) => (
        <ContentRow key={section.id} section={section} panels />
      ))}
    </>
  );
}
