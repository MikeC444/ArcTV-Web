import { useEffect, useRef, useState, type ReactNode } from "react";
import { MdAdd, MdCheck, MdCheckCircle, MdDownload, MdOutlineCheckCircle, MdOutlineThumbDown, MdOutlineThumbUp, MdPerson, MdPlayArrow, MdTheaters, MdThumbDown, MdThumbUp, MdVolumeOff, MdVolumeUp } from "react-icons/md";
import { episodeKey, type EpisodeStatus } from "../../domain/episodeProgress";
import type { Content, Episode, Season } from "../../domain/types";
import { formatRuntime, pluralize } from "../../lib/format";
import { sharpBackdrop } from "../../lib/imageSize";
import { routes } from "../../lib/routes";
import { BackButton } from "./BackButton";
import { metahub, Picture } from "./HomePanel";
import { PanelTrailer, usePanelTrailer } from "./PanelTrailer";
import { ScrollRow } from "./ScrollRow";
import { Shimmer } from "./Skeletons";
import { Surface } from "./Surface";
import { WideTiles, WideTilesSkeleton } from "./WideTiles";

interface EpisodeActions {
  statuses: Map<string, EpisodeStatus>;
  /** Episodes a file was clicked for in this visit. */
  downloaded: Set<string>;
  onSetWatched?: (episodes: Episode[], watched: boolean) => void;
  onDownload: (episode: Episode) => void;
  onPlay: (episode: Episode) => void;
}

interface DetailWideProps {
  content: Content;
  /** Null while they are being looked up. */
  similar: Content[] | null;
  /** The full release date, or the year; null while it is being looked up. */
  releaseLabel: string | null;
  playLabel: string;
  onPlay: () => void;
  trailer: { ready: boolean; none: boolean; open: () => void };
  onDownload: () => void;
  inList: boolean;
  onToggleList: () => void;
  watched: boolean;
  onToggleWatched: () => void;
  /** What was said of this title, "offer" when pressing explains ArcTV Plus instead, null when the two buttons are not shown. */
  feedback: "like" | "dislike" | "none" | "offer" | null;
  onFeedback: (value: "like" | "dislike") => void;
  /** The episode the Play button plays. */
  nextEpisode?: Episode;
  episodes: EpisodeActions;
  /** A popup is over the page: the trailer in the picture stops. */
  covered: boolean;
  /** Popups. */
  children?: ReactNode;
}

/**
 * A title's page on anything wider than a phone, in the arrangement of the Search page: what it is and a menu of what can be done with it stay at the left;
 * the cast is under that menu; at the right a show has its episodes as a list, a film its picture, and both more titles like it. Phones keep the page in Detail.tsx.
 */
export function DetailWide({ content, similar, releaseLabel, playLabel, onPlay, trailer, onDownload, inList, onToggleList, watched, onToggleWatched, feedback, onFeedback, nextEpisode, episodes, covered, children }: DetailWideProps) {
  const [active, setActive] = useState<string | null>(null);
  const side = useRef<HTMLDivElement>(null);
  // the column stays in view while the page scrolls; one taller than the window first scrolls to its end (its height goes into where it sticks, see .dwide__side)
  useEffect(() => {
    const el = side.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => el.style.setProperty("--side-height", `${el.offsetHeight}px`));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const isShow = content.type === "TV_SHOW";
  const seasons = content.seasons.filter((s) => s.seasonNumber > 0).length;
  const own = content.backdropUrl !== content.posterUrl ? content.backdropUrl : null;
  const facts = [isShow ? "Show" : "Movie", releaseLabel, isShow ? (seasons ? pluralize(seasons, "Season") : null) : content.runtimeMinutes ? formatRuntime(content.runtimeMinutes).replace(/^0h /, "") : null].filter(Boolean);
  // names alone are one line of text; with photos or parts they are a row to scroll
  const castRow = content.cast.some((member) => member.photoUrl || member.role);
  const plus = feedback === "offer" ? ", with ArcTV Plus" : "";
  return (
    <div className="dwide">
      <div className="dwide__behind" aria-hidden="true">
        <Picture className="dwide__blur" sources={[own, metahub("background", content.id), content.posterUrl]} />
      </div>
      <div ref={side} className="dwide__side">
        <BackButton fallback={routes.home} />
        <h1 className="dwide__title">
          <span className="sr-only">{content.title}</span>
          <Picture className="dwide__logo" sources={[content.logoUrl, metahub("logo", content.id)]} fallback={<span className="dwide__name clamp-3" aria-hidden="true">{content.title}</span>} />
        </h1>
        <p className="dwide__facts">
          {facts.map((part) => (
            <span key={part}>{part}</span>
          ))}
          {content.ageRating ? <span><b>{content.ageRating}</b></span> : null}
          {content.rating != null ? (
            <span>
              <span aria-hidden="true">⭐</span> {content.rating.toFixed(1)} <span className="sr-only">IMDb Rating</span>
            </span>
          ) : null}
        </p>
        {content.genres.length ? <p className="dwide__genres">{content.genres.map((g) => g.name).join(", ")}</p> : null}
        {content.description ? <p className="dwide__desc">{content.description}</p> : null}
        <div className="dwide__menu" role="group" aria-label="Actions">
          <MenuButton icon={<MdPlayArrow />} text={playLabel} main onClick={onPlay} />
          <MenuButton icon={<MdTheaters />} text="Trailer" disabled={!trailer.ready} title={trailer.none ? "No trailer found for this title" : undefined} onClick={trailer.open} />
          <MenuButton icon={<MdDownload />} text={isShow && nextEpisode ? `Download S${nextEpisode.seasonNumber}E${nextEpisode.episodeNumber}` : "Download"} onClick={onDownload} />
          <MenuButton icon={inList ? <MdCheck /> : <MdAdd />} text={inList ? "Remove from My List" : "Add to My List"} onClick={onToggleList} />
          <MenuButton icon={watched ? <MdCheckCircle /> : <MdOutlineCheckCircle />} text={watched ? "Remove from Watched" : "Mark as watched"} onClick={onToggleWatched} />
          {feedback ? (
            <div className="dwide__pair">
              <MenuButton icon={feedback === "like" ? <MdThumbUp /> : <MdOutlineThumbUp />} text="Like" label={`${feedback === "like" ? "Remove like" : "Like"}${plus}`} pressed={plus ? undefined : feedback === "like"} onClick={() => onFeedback("like")} />
              <MenuButton icon={feedback === "dislike" ? <MdThumbDown /> : <MdOutlineThumbDown />} text="Not for me" label={`${feedback === "dislike" ? "Remove “Not for me”" : "Not for me"}${plus}`} pressed={plus ? undefined : feedback === "dislike"} onClick={() => onFeedback("dislike")} />
            </div>
          ) : null}
        </div>
        {castRow ? <Cast cast={content.cast} /> : content.cast.length ? (
          <p className="dwide__cast">
            <b>Cast</b> {content.cast.map((member) => member.name).join(", ")}
          </p>
        ) : null}
      </div>
      <div className="dwide__main">
        {isShow && content.seasons.length > 0 ? (
          <Episodes seasons={content.seasons} next={nextEpisode} {...episodes} />
        ) : (
          <BigPicture content={content} sources={[sharpBackdrop(own), own, metahub("background", content.id), content.posterUrl]} covered={covered} />
        )}
        {!similar ? <WideTilesSkeleton title="More like this" /> : similar.length ? <WideTiles title="More like this" items={similar} active={active} onActive={setActive} /> : null}
      </div>
      {children}
    </div>
  );
}

/** A film's picture with its logo. Its trailer plays in their place by itself, as in Home's panels: silent until asked, and only while most of it is on screen. */
function BigPicture({ content, sources, covered }: { content: Content; sources: (string | null)[]; covered: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(([entry]) => setInView(!!entry && entry.intersectionRatio >= 0.5), { threshold: 0.5 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const { trailers, playing, setPlaying, sound, setSound } = usePanelTrailer(content, inView && !covered, null);
  /** The trailer that has been on screen: it waits, paused, while the picture is out of sight, and goes on from there. */
  const [begun, setBegun] = useState<readonly string[] | null>(null);
  const live = trailers.length > 0;
  const ids = live ? trailers : begun;
  const onPlaying = (now: boolean) => {
    setPlaying(now);
    if (now) setBegun(trailers);
    else if (live) setBegun(null); // it has ended
  };
  return (
    <div ref={box} className="dwide__picture" data-playing={playing || undefined}>
      <Picture className="card__img" sources={sources} />
      {ids ? <PanelTrailer ids={ids} paused={!live} onPlaying={onPlaying} /> : null}
      <div className="dwide__shade" />
      <Picture className="dwide__mark" sources={[content.logoUrl, metahub("logo", content.id)]} fallback={<span className="dwide__mark dwide__mark--name clamp-2" aria-hidden="true">{content.title}</span>} />
      {playing ? (
        <button type="button" className="panel__sound" aria-label={sound ? "Turn the trailer's sound off" : "Turn the trailer's sound on"} title={sound ? "Sound off" : "Sound on"} onClick={() => setSound(!sound)}>
          {sound ? <MdVolumeUp aria-hidden="true" /> : <MdVolumeOff aria-hidden="true" />}
        </button>
      ) : null}
    </div>
  );
}

/** The page's outline while the title is being looked up. */
export const DetailWideSkeleton = () => (
  <div className="dwide" aria-busy="true" aria-label="Loading">
    <div className="dwide__side">
      <Shimmer width="70%" height="calc(96 * var(--dp))" style={{ marginTop: "calc(72 * var(--dp))" }} />
      <Shimmer width="88%" height="calc(18 * var(--dp))" style={{ marginTop: "calc(24 * var(--dp))" }} />
      <Shimmer height="calc(74 * var(--dp))" style={{ marginTop: "calc(14 * var(--dp))" }} />
      <Shimmer height="calc(50 * var(--dp))" radius="calc(12 * var(--dp))" style={{ marginTop: "calc(22 * var(--dp))" }} />
    </div>
    <div className="dwide__main">
      <Shimmer height="min(56vh, 40vw)" radius="calc(24 * var(--dp))" />
    </div>
  </div>
);

function MenuButton({ icon, text, label, main, disabled, title, pressed, onClick }: { icon: ReactNode; text: string; label?: string; main?: boolean; disabled?: boolean; title?: string; pressed?: boolean; onClick: () => void }) {
  return (
    <Surface className={`dmenu${main ? " dmenu--main" : ""}`} ariaLabel={label ?? text} ariaPressed={pressed} disabled={disabled} title={title} onClick={onClick} dataAttrs={main ? { autofocus: true } : undefined}>
      <span className="dmenu__inner">
        {icon}
        <span className="ellipsis">{text}</span>
      </span>
    </Surface>
  );
}

function Episodes({ seasons, next, statuses, downloaded, onSetWatched, onDownload, onPlay }: { seasons: Season[]; next?: Episode } & EpisodeActions) {
  const [selected, setSelected] = useState(Math.max(0, seasons.findIndex((s) => s.seasonNumber === next?.seasonNumber)));
  const season = seasons[selected];
  if (!season) return null;
  const watchedOf = (e: Episode) => statuses.get(episodeKey(e.seasonNumber, e.episodeNumber))?.watched === true;
  const allWatched = season.episodes.length > 0 && season.episodes.every(watchedOf);
  return (
    <section className="deps" aria-label="Seasons">
      <h2 className="sr-only">Seasons</h2>
      {seasons.length > 1 ? (
        <div className="deps__seasons" role="group" aria-label="Choose a season">
          {seasons.map((s, i) => (
            <button type="button" key={s.seasonNumber} className="deps__season" aria-pressed={i === selected} onClick={() => setSelected(i)}>
              {s.name}
            </button>
          ))}
        </div>
      ) : null}
      <div className="deps__head">
        <h3 className="deps__title">{season.name}</h3>
        <span>{pluralize(season.episodes.length, "Episode")}</span>
        {onSetWatched ? (
          <button type="button" className="seasons__mark" aria-pressed={allWatched} aria-label={allWatched ? `Mark ${season.name} as not watched` : `Mark ${season.name} as watched`} onClick={() => onSetWatched(season.episodes, !allWatched)}>
            {allWatched ? <MdCheckCircle aria-hidden="true" /> : <MdOutlineCheckCircle aria-hidden="true" />}
            <span>{allWatched ? "Season watched" : "Mark season watched"}</span>
          </button>
        ) : null}
      </div>
      <ol className="deps__list" key={season.seasonNumber}>
        {season.episodes.map((episode) => {
          const key = episodeKey(episode.seasonNumber, episode.episodeNumber);
          const watched = watchedOf(episode);
          const fraction = watched ? 0 : statuses.get(key)?.fraction ?? 0;
          const percent = Math.round(fraction * 100);
          return (
            <li key={episode.id} className="dep" data-watched={watched || undefined} data-next={episode.id === next?.id || undefined}>
              <button type="button" className="dep__play" onClick={() => onPlay(episode)} aria-label={`Play episode ${episode.episodeNumber}: ${episode.title}${watched ? ", watched" : percent ? `, ${percent}% watched` : ""}`}>
                <span className="dep__thumb">
                  <Picture className="card__img" lazy sources={[episode.thumbnailUrl]} />
                  <span className="dep__icon" aria-hidden="true"><MdPlayArrow /></span>
                  {watched ? <span className="card__watched" aria-hidden="true"><MdCheck /></span> : null}
                  {percent ? <span className="card__progress" aria-hidden="true"><span style={{ width: `${percent}%` }} /></span> : null}
                </span>
                <span className="dep__text">
                  <span className="dep__title">
                    <span className="clamp-2">{`${episode.episodeNumber}. ${episode.title}`}</span>
                    {episode.runtimeMinutes ? <small>{episode.runtimeMinutes}m</small> : null}
                  </span>
                  {episode.description ? <span className="dep__desc clamp-3">{episode.description}</span> : null}
                </span>
              </button>
              <button type="button" className="dep__act" data-downloaded={downloaded.has(key) || undefined} aria-label={`Download episode ${episode.episodeNumber}: ${episode.title}`} title="Download" onClick={() => onDownload(episode)}>
                <MdDownload aria-hidden="true" />
              </button>
              {onSetWatched ? (
                <button type="button" className="dep__act dep__act--watch" aria-pressed={watched} aria-label={watched ? `Mark episode ${episode.episodeNumber} as not watched` : `Mark episode ${episode.episodeNumber} as watched`} title={watched ? "Watched" : "Mark as watched"} onClick={() => onSetWatched([episode], !watched)}>
                  {watched ? <MdCheckCircle aria-hidden="true" /> : <MdOutlineCheckCircle aria-hidden="true" />}
                </button>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Cast({ cast }: { cast: Content["cast"] }) {
  return (
    <section className="dcast" aria-label="Cast">
      <h2 className="dcast__title">Cast</h2>
      <ScrollRow label="Cast" className="row__scroller hide-scroll cast__list" contentKey={cast.length} centerOn=".cast__avatar" role="group" ariaLabel="Cast members" tabIndex={0}>
        {cast.map((member) => (
          <div className="cast__member" key={member.name}>
            <span className="cast__avatar" aria-hidden="true">{member.photoUrl ? <img src={member.photoUrl} alt="" referrerPolicy="no-referrer" /> : <MdPerson />}</span>
            <span className="clamp-2 t-label-lg">{member.name}</span>
            {member.role ? <span className="ellipsis t-label-sm c-text-2">{member.role}</span> : null}
          </div>
        ))}
      </ScrollRow>
    </section>
  );
}
