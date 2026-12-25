import { memo, useCallback, useEffect, useMemo, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { MdCheck, MdMoreVert, MdPlayArrow, MdVolumeOff, MdVolumeUp } from "react-icons/md";
import type { Content, RowStyle } from "../../domain/types";
import { formatRuntime, pluralize } from "../../lib/format";
import { sharpPoster } from "../../lib/imageSize";
import { useAuth } from "../../state/auth";
import { useCardMenu } from "../../state/cardMenu";
import { useCardTarget } from "../../state/cardTarget";
import { stashDetailPreview } from "../../state/pendingDetail";
import { useTitleDetails } from "../../state/titleLogo";
import { useTrailer } from "../../state/trailer";
import { autoplayWelcome, useTrailerAutoplay } from "../../state/trailerAutoplay";
import { PanelTrailer } from "./PanelTrailer";
import { Surface } from "./Surface";

/** How long the mouse rests on a panel before it opens, so crossing the page does not set the rows off; moving along a row that is already open is quicker. */
const OPEN_MS = 220;
const OPEN_NEXT_MS = 70;
const CLOSE_MS = 160;
/** How long a panel stays open before its trailer is fetched, unseen at first (see PanelTrailer): it is on screen about five seconds later. */
const TRAILER_MS = 200;

/** "2h 7m", and "46m" rather than "0h 46m". */
const length = (minutes: number) => formatRuntime(minutes).replace(/^0h /, "");

/** Metahub's picture of an IMDb title. */
export const metahub = (kind: "poster" | "background" | "logo", id: string) => (/^tt\d+$/.test(id) ? `https://images.metahub.space/${kind}/medium/${id}/img` : null);

/** The first of `sources` that loads; `fallback` when none does. */
export function Picture({ sources, className, lazy, fallback = null }: { sources: (string | null | undefined)[]; className: string; lazy?: boolean; fallback?: ReactNode }) {
  const [failed, setFailed] = useState<readonly string[]>([]);
  const src = sources.find((url) => !!url && !failed.includes(url));
  if (!src) return <>{fallback}</>;
  return <img className={className} src={src} alt="" loading={lazy ? "lazy" : "eager"} decoding="async" draggable={false} referrerPolicy="no-referrer" onError={() => setFailed((list) => [...list, src])} />;
}

interface HomePanelProps {
  content: Content;
  style: RowStyle;
  open: boolean;
  /** Another panel of the row (or this one) is open. */
  rowOpen: boolean;
  /** Must be stable: the row re-renders only the panels whose own state changed. */
  onOpenChange: (id: string, open: boolean) => void;
}

/**
 * A title in one of Home's (and Search's) rows on anything wider than a phone: at rest only its tall poster. Resting the mouse on it, or moving keyboard focus to it, opens it in place:
 * it widens to its landscape picture (the panels after it move along) with the title's logo, and a line of facts and the description appear below.
 * Left open, it plays the title's trailer over the picture, without sound until asked, and stops as soon as it closes.
 */
export const HomePanel = memo(function HomePanel({ content, style, open, rowOpen, onOpenChange }: HomePanelProps) {
  const openMenu = useCardMenu((s) => s.open);
  const isCw = style === "CONTINUE_WATCHING";
  const target = useCardTarget(content, isCw);
  const rootRef = useRef<HTMLDivElement>(null);
  // the landscape side is built the first time the panel opens and then kept, so it can fade out again
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  const details = useTitleDetails(content, opened);

  const autoplay = useTrailerAutoplay((s) => s.enabled);
  const sound = useTrailerAutoplay((s) => s.sound);
  const setSound = useTrailerAutoplay((s) => s.setSound);
  const signedIn = useAuth((s) => s.status === "signedIn");
  const [lingered, setLingered] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!open || !autoplay || !autoplayWelcome()) return undefined;
    const wait = window.setTimeout(() => setLingered(true), TRAILER_MS);
    const onHide = () => document.hidden && setLingered(false); // another tab or app came to the front
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearTimeout(wait);
      document.removeEventListener("visibilitychange", onHide);
      setLingered(false);
    };
  }, [open, autoplay]);
  const known = content.trailerIds?.length ? content.trailerIds : details?.trailerIds;
  // the account's own lookup (the Trailer button's) is only asked for a title whose addon lists none
  const lookup = useTrailer(content, lingered && signedIn && !known?.length);
  const looked = lookup.kind === "found" ? lookup.value : null;
  const trailers = useMemo(() => (known?.length ? known : looked ? [looked] : []), [known, looked]);

  const timer = useRef<number | null>(null);
  const cancel = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const later = (next: boolean, ms: number) => {
    cancel();
    timer.current = window.setTimeout(() => {
      timer.current = null;
      onOpenChange(content.id, next);
    }, ms);
  };
  useEffect(() => cancel, [cancel]);

  // Opens on a real movement of the mouse only: the page scrolling a panel under a resting mouse does not count.
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || (!event.movementX && !event.movementY)) return;
    if (open) cancel();
    else if (timer.current === null) later(true, rowOpen ? OPEN_NEXT_MS : OPEN_MS);
  };
  const onPointerLeave = () => (open ? later(false, CLOSE_MS) : cancel());
  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    if (open) cancel(); // focus moved within the panel, to its sound button
    if (!event.target.matches(".card__surface:focus-visible")) return;
    cancel();
    onOpenChange(content.id, true);
  };
  const onBlur = () => (open ? later(false, CLOSE_MS) : cancel());

  // while it opens (and its neighbours close), keep the whole of it inside the row's margins
  useEffect(() => {
    const el = rootRef.current;
    const strip = el?.closest<HTMLElement>(".row__scroller");
    if (!open || !el || !strip || typeof ResizeObserver === "undefined") return undefined;
    const keepInView = () => {
      const pad = parseFloat(getComputedStyle(strip).paddingLeft) || 0;
      const outer = strip.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const over = box.right - (outer.right - pad);
      const under = box.left - (outer.left + pad);
      if (under < 0) strip.scrollLeft += under;
      else if (over > 0) strip.scrollLeft += Math.min(over, under);
    };
    const observer = new ResizeObserver(keepInView);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open]);

  const progress = content.watchProgress;
  const fraction = progress && progress.durationMs > 0 ? Math.min(1, Math.max(0, progress.positionMs / progress.durationMs)) : 0;
  const episode = isCw && progress?.seasonNumber != null && progress.episodeNumber != null ? `S${progress.seasonNumber} E${progress.episodeNumber}` : null;
  const minutesLeft = isCw && progress && progress.durationMs > progress.positionMs ? Math.max(1, Math.round((progress.durationMs - progress.positionMs) / 60_000)) : null;

  const seasons = (details?.seasons.length ? details.seasons : content.seasons).filter((s) => s.seasonNumber > 0).length;
  const runtime = content.runtimeMinutes ?? details?.runtimeMinutes;
  const rating = content.rating ?? details?.rating;
  const facts = [
    content.type === "TV_SHOW" ? "Show" : "Movie",
    (content.genres[0] ?? details?.genres[0])?.name,
    content.year ?? details?.year,
    content.type === "TV_SHOW" ? (seasons ? pluralize(seasons, "Season") : null) : runtime ? length(runtime) : null,
    content.ageRating ?? details?.ageRating,
  ].filter(Boolean);
  const description = content.description || details?.description;
  const note = isCw ? [episode, minutesLeft !== null ? `${length(minutesLeft)} left` : null].filter(Boolean).join(" · ") : content.recommendReason ?? (rating != null ? `${rating.toFixed(1)} on IMDb` : null);
  const noteIcon = isCw ? <MdPlayArrow /> : content.recommendReason ? "👍" : "⭐";

  return (
    <div ref={rootRef} className="card panel" data-cw={isCw || undefined} data-open={open || undefined} data-playing={(open && playing) || undefined} onPointerMove={onPointerMove} onPointerLeave={onPointerLeave} onFocus={onFocus} onBlur={onBlur}>
      <Surface
        to={target}
        className="card__surface"
        onClick={() => stashDetailPreview(content)}
        onLongPress={() => openMenu(content)}
        ariaLabel={`${content.title}${content.year ? ` (${content.year})` : ""}${content.watched ? ", watched" : ""}`}
        dataAttrs={{ contentId: content.id }}
      >
        <Picture className="card__img panel__poster" lazy sources={[sharpPoster(content.posterUrl), content.posterUrl, metahub("poster", content.id), content.backdropUrl]} fallback={<div className="card__placeholder">{content.title}</div>} />
        {opened ? (
          <div className="panel__wide">
            <Picture className="panel__backdrop" sources={[content.backdropUrl, metahub("background", content.id), details?.backdropUrl]} />
            {open && lingered && trailers.length ? <PanelTrailer ids={trailers} onPlaying={setPlaying} /> : null}
            <div className="panel__scrim" />
            <img className="panel__mark" src="/icon-192.png" alt="" draggable={false} />
            <Picture className="panel__logo" sources={[content.logoUrl, metahub("logo", content.id), details?.logoUrl]} fallback={<span className="panel__name clamp-2">{content.title}</span>} />
            {note ? (
              <span className="panel__note">
                <span aria-hidden="true">{noteIcon}</span> {note}
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="panel__corner">
          {content.watched ? (
            <span className="card__watched" aria-hidden="true">
              <MdCheck />
            </span>
          ) : null}
          {episode ? <span className="panel__episode">{episode}</span> : null}
        </div>
        {isCw && progress ? (
          <div className="card__progress" role="progressbar" aria-valuenow={Math.round(fraction * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Watched so far">
            <span style={{ width: `${fraction * 100}%` }} />
          </div>
        ) : null}
      </Surface>
      {open && playing ? (
        <button type="button" className="panel__sound" data-spatial="skip" aria-label={sound ? "Turn the trailer's sound off" : "Turn the trailer's sound on"} title={sound ? "Sound off" : "Sound on"} onClick={() => setSound(!sound)}>
          {sound ? <MdVolumeUp aria-hidden="true" /> : <MdVolumeOff aria-hidden="true" />}
        </button>
      ) : null}
      <button type="button" className="card__more" aria-label={`More options for ${content.title}`} aria-haspopup="dialog" onClick={() => openMenu(content)}>
        <MdMoreVert aria-hidden="true" />
      </button>
      <div className="card__title">{content.title}</div>
      {opened ? (
        <div className="panel__info">
          <p className="panel__facts">
            {facts.map((part) => (
              <span key={part}>{part}</span>
            ))}
          </p>
          {description ? <p className="panel__desc clamp-3">{description}</p> : null}
        </div>
      ) : null}
    </div>
  );
});
