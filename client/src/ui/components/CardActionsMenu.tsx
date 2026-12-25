import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MdAdd, MdCheck, MdChevronRight, MdClose, MdDelete, MdInfo, MdList, MdOutlineCheckCircle, MdPlayArrow, MdThumbDown, MdThumbUp, MdOutlineThumbDown, MdOutlineThumbUp, MdVisibilityOff } from "react-icons/md";
import { useNavigate } from "react-router-dom";
import type { Content } from "../../domain/types";
import { formatElapsed, formatRuntime, pluralize } from "../../lib/format";
import { sharpBackdrop, sharpPoster } from "../../lib/imageSize";
import { routes } from "../../lib/routes";
import { useWideLayout } from "../../lib/useWideLayout";
import { useAuth } from "../../state/auth";
import { useCardMenu } from "../../state/cardMenu";
import { useContinueWatching } from "../../state/continueWatching";
import { useAccountAction } from "../../state/hooks";
import { findLastStreamId } from "../../state/lastSource";
import { useFeedback } from "../../state/feedback";
import { useMyList } from "../../state/myList";
import { usePickedDismissed } from "../../state/pickedDismissed";
import { useHasPlus } from "../../state/plusAccess";
import { usePlusInvite } from "../../state/plusInvite";
import { useCanOfferPlus } from "../../state/plusNudge";
import { useTitleDetails } from "../../state/titleLogo";
import { metahub, Picture } from "./HomePanel";
import { Surface } from "./Surface";

/** ui/components/CardActionsMenu.kt — what holding OK on a poster (or right-click / long-press) opens. */
export function CardActionsMenu() {
  const wide = useWideLayout();
  const content = useCardMenu((s) => s.target);
  const close = useCardMenu((s) => s.close);
  const navigate = useNavigate();
  const userId = useAuth((s) => s.user?.id);
  const items = useMyList((s) => s.items);
  const toggle = useAccountAction(useMyList((s) => s.toggle));
  const toggleWatched = useAccountAction(useMyList((s) => s.toggleWatched));
  const removeFromContinueWatching = useContinueWatching((s) => s.removeEntry);
  const hasPlus = useHasPlus();
  const canOffer = useCanOfferPlus();
  const feedback = useFeedback((s) => (content ? s.entries[content.id]?.value : undefined));
  const toggleFeedback = useAccountAction(useFeedback((s) => s.toggle));
  const dismissPick = usePickedDismissed((s) => s.dismiss);
  const first = useRef<HTMLElement>(null);
  const anchor = useCardMenu((s) => s.anchor);
  const beside = wide && !!content && !!anchor;
  const { menu, light } = useBeside(beside ? anchor : null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [note, setNote] = useState(""); // what the last button press did, read out to screen readers (the buttons show it too)

  useEffect(() => {
    setNote("");
    setLogoFailed(false);
  }, [content]);

  useEffect(() => {
    if (!content) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Backspace") {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    const timer = window.setTimeout(() => first.current?.focus({ preventScroll: true }), 30);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(timer);
    };
  }, [content, close]);

  const state = useMemo(() => {
    if (!content) return null;
    const saved = items.find((i) => i.id === content.id);
    return { inList: !!saved, watched: saved?.watched === true };
  }, [content, items]);

  if (!content || !state) return null;
  const providerId = content.providerId;
  const progress = content.watchProgress;

  const go = (to: string) => {
    close();
    navigate(to);
  };
  const play = () => {
    if (!providerId) return;
    const season = progress?.seasonNumber ?? null;
    const episode = progress?.episodeNumber ?? null;
    const last = userId ? findLastStreamId(userId, providerId, content.id, content.type, season, episode) : null;
    go(last ? routes.player(providerId, content.type, content.id, season, episode, last) : routes.sources(providerId, content.type, content.id, season, episode));
  };

  // Taking a title out of Continue Watching does not mark it watched: its saved position is forgotten and it starts from the beginning next time.
  const continueWatchingRemoval =
    progress && providerId
      ? () => {
          removeFromContinueWatching(providerId, content.id, content.type);
          close();
        }
      : null;

  const pickedRemoval =
    hasPlus && content.pickedForYou ? (
      <Surface
        className="cardmenu__row"
        radius="10px"
        onClick={() => {
          dismissPick(content.id); // out of the row only: not a Like or Not for me, so it does not touch your taste profile
          close();
        }}
      >
        <MdVisibilityOff />
        <span>Remove from Picked for you</span>
      </Surface>
    ) : null;

  return (
    <div className={wide ? "scrim cardmenu__scrim cardmenu__scrim--modern" : "scrim cardmenu__scrim"} data-beside={beside || undefined} onMouseDown={(e) => e.target === e.currentTarget && close()} role="presentation">
      {beside ? <div ref={light} className="cardmenu__light" /> : null}
      <div ref={menu} className="cardmenu" role="dialog" aria-modal="true" aria-label={`Actions for ${content.title}`} data-spatial-trap="true">
        <Surface className="cardmenu__close" radius="999px" ariaLabel="Close" onClick={close} clickSound="back">
          <MdClose />
        </Surface>

        <div className="sr-only" role="status" aria-live="polite">{note}</div>

        {wide ? (
          <Head key={content.id} content={content} />
        ) : content.backdropUrl ? (
          <div className="cardmenu__banner">
            <img className="cardmenu__backdrop" src={sharpBackdrop(content.backdropUrl) ?? content.backdropUrl} alt="" referrerPolicy="no-referrer" />
            <div className="cardmenu__shade" />
            {content.logoUrl && !logoFailed ? (
              <img className="cardmenu__logo" src={content.logoUrl} alt={content.title} referrerPolicy="no-referrer" onError={() => setLogoFailed(true)} />
            ) : (
              <div className="cardmenu__bannertitle clamp-2">{content.title}</div>
            )}
          </div>
        ) : (
          <div className="cardmenu__top">
            <img className="cardmenu__poster" src={content.posterUrl ?? undefined} alt="" referrerPolicy="no-referrer" />
            <div className="cardmenu__title clamp-3">{content.title}</div>
          </div>
        )}

        <Surface ref={first} className="cardmenu__play" radius="12px" onClick={play}>
          <MdPlayArrow />
          {progress ? `Resume from ${formatElapsed(progress.positionMs)}` : "Play"}
        </Surface>

        <div className="cardmenu__grid">
          <Surface
            className="cardmenu__secondary"
            radius="12px"
            ariaLabel={state.inList ? "Remove from My List" : "Add to My List"}
            dataAttrs={{ on: state.inList }}
            onClick={() => {
              toggle(content);
              setNote(state.inList ? "Removed from My List" : "Added to My List");
            }}
          >
            {state.inList ? <MdCheck /> : <MdAdd />}
            {state.inList ? "In My List" : "Add to My List"}
          </Surface>
          <Surface
            className="cardmenu__secondary"
            radius="12px"
            ariaLabel={state.watched ? "Mark as unwatched" : "Mark as watched"}
            dataAttrs={{ on: state.watched }}
            onClick={() => {
              toggleWatched(content);
              setNote(state.watched ? "Marked as unwatched" : "Marked as watched");
            }}
          >
            {state.watched ? <MdCheck /> : <MdOutlineCheckCircle />}
            {state.watched ? "Watched" : "Mark as watched"}
          </Surface>
          {hasPlus ? (
            <>
              <Surface
                className="cardmenu__secondary"
                radius="12px"
                ariaPressed={feedback === "like"}
                ariaLabel={feedback === "like" ? "Remove like" : "Like"}
                dataAttrs={{ on: feedback === "like" }}
                onClick={() => {
                  toggleFeedback(content, "like");
                  setNote(feedback === "like" ? "Like removed" : "Liked");
                }}
              >
                {feedback === "like" ? <MdThumbUp /> : <MdOutlineThumbUp />}
                Like
              </Surface>
              <Surface
                className="cardmenu__secondary"
                radius="12px"
                ariaPressed={feedback === "dislike"}
                ariaLabel={feedback === "dislike" ? "Remove “Not for me”" : "Not for me"}
                dataAttrs={{ on: feedback === "dislike" }}
                onClick={() => {
                  toggleFeedback(content, "dislike");
                  setNote(feedback === "dislike" ? "Not for me removed" : "Marked Not for me");
                }}
              >
                {feedback === "dislike" ? <MdThumbDown /> : <MdOutlineThumbDown />}
                Not for me
              </Surface>
            </>
          ) : canOffer ? (
            <>
              {/* Without Plus the buttons are still here: pressing one explains what Picked for you does with them. Nothing is stored. */}
              {(["like", "dislike"] as const).map((kind) => (
                <Surface
                  key={kind}
                  className="cardmenu__secondary"
                  radius="12px"
                  ariaLabel={kind === "like" ? "Like, with ArcTV Plus" : "Not for me, with ArcTV Plus"}
                  onClick={() => {
                    close();
                    usePlusInvite.getState().open("picked");
                  }}
                >
                  {kind === "like" ? <MdOutlineThumbUp /> : <MdOutlineThumbDown />}
                  {kind === "like" ? "Like" : "Not for me"}
                  <span className="plus__soon" data-kind="plus" aria-hidden="true">Plus</span>
                </Surface>
              ))}
            </>
          ) : null}
        </div>

        <div className="cardmenu__list">
          {wide ? null : pickedRemoval}
          {providerId ? (
            <Surface className="cardmenu__row" radius="10px" onClick={() => go(routes.detail(providerId, content.type, content.id, content.title))}>
              <MdInfo />
              <span>View details</span>
              <MdChevronRight className="cardmenu__chevron" />
            </Surface>
          ) : null}
          {continueWatchingRemoval ? (
            <Surface className="cardmenu__row" radius="10px" dataAttrs={{ destructive: true }} onClick={continueWatchingRemoval}>
              <MdDelete />
              <span>Remove from Continue Watching</span>
            </Surface>
          ) : null}
          {providerId ? (
            <Surface className="cardmenu__row" radius="10px" onClick={() => go(routes.sources(providerId, content.type, content.id, progress?.seasonNumber, progress?.episodeNumber, true))}>
              <MdList />
              <span>Choose source</span>
              <MdChevronRight className="cardmenu__chevron" />
            </Surface>
          ) : null}
          {wide ? pickedRemoval : null}
        </div>
      </div>
    </div>
  );
}

const GAP = 14;
const EDGE = 12;

/**
 * Keeps the menu beside the poster it was opened from, on the side with room for it, and the light on that poster. It follows the poster, which is often still
 * moving when the menu opens: Home's opened panel closes, a poster under the mouse shrinks back.
 */
function useBeside(anchor: HTMLElement | null) {
  const menu = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!anchor) return undefined;
    let last = "";
    let frame = 0;
    const place = () => {
      const box = menu.current;
      const lit = light.current;
      const at = anchor.getBoundingClientRect();
      // adding a title to My List, say, can take its poster out of the row: the menu stays where it is, and the light goes out
      if (lit) lit.dataset.off = String(at.width === 0);
      if (box && lit && at.width > 0) {
        const { clientWidth: pageW, clientHeight: pageH } = document.documentElement;
        const width = Math.min(at.width, anchor.querySelector<HTMLElement>(".panel__poster")?.offsetWidth || at.width); // a closing panel: its width at rest
        const now = [at.left, at.top, width, at.height, box.offsetWidth, box.offsetHeight, pageW, pageH].join();
        if (now !== last) {
          last = now;
          const right = at.left + width + GAP;
          const left = at.left - GAP - box.offsetWidth;
          const fitsRight = right + box.offsetWidth <= pageW - EDGE;
          const onLeft = !fitsRight && (left >= EDGE || at.left > pageW - at.left - width);
          const within = (value: number, size: number, page: number) => Math.max(EDGE, Math.min(value, page - EDGE - size));
          box.style.left = `${within(onLeft ? left : right, box.offsetWidth, pageW)}px`;
          box.style.top = `${within(at.top + (at.height - box.offsetHeight) / 2, box.offsetHeight, pageH)}px`;
          box.dataset.side = onLeft ? "left" : "right";
          const top = Math.max(at.top, document.querySelector(".topnav")?.getBoundingClientRect().bottom ?? 0); // the part under the top bar stays dark
          lit.style.cssText = `left:${at.left}px;top:${top}px;width:${width}px;height:${Math.max(0, at.bottom - top)}px;border-radius:${getComputedStyle(anchor).borderRadius}`;
        }
      }
      frame = requestAnimationFrame(place);
    };
    place();
    // the page stays put behind it, like behind any right-click menu; a menu taller than the window still scrolls
    const onWheel = (event: WheelEvent) => {
      const box = menu.current;
      if (!box || !box.contains(event.target as Node) || box.scrollHeight <= box.clientHeight) event.preventDefault();
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("wheel", onWheel);
    };
  }, [anchor]);
  return { menu, light };
}

/** The top of the menu on anything wider than a phone: the title's picture with its logo, and a line of facts. */
function Head({ content }: { content: Content }) {
  const details = useTitleDetails(content, true); // cards carry only part of it
  // an addon without a landscape picture sends the poster in its place: anything wide is better than that
  const own = content.backdropUrl !== content.posterUrl ? content.backdropUrl : null;
  const isShow = content.type === "TV_SHOW";
  const seasons = (details?.seasons.length ? details.seasons : content.seasons).filter((s) => s.seasonNumber > 0).length;
  const runtime = content.runtimeMinutes ?? details?.runtimeMinutes;
  const rating = content.rating ?? details?.rating;
  const facts = [isShow ? "Show" : "Movie", content.year ?? details?.year, isShow ? (seasons ? pluralize(seasons, "Season") : null) : runtime ? formatRuntime(runtime).replace(/^0h /, "") : null].filter(Boolean);
  return (
    <>
      <div className="cardmenu__banner">
        <Picture
          className="cardmenu__backdrop"
          sources={[sharpBackdrop(own), own, metahub("background", content.id), details?.backdropUrl]}
          fallback={<Picture className="cardmenu__backdrop" sources={[sharpPoster(content.posterUrl), content.posterUrl]} />}
        />
        <div className="cardmenu__shade" />
        <Picture className="cardmenu__logo" alt={content.title} sources={[content.logoUrl, metahub("logo", content.id), details?.logoUrl]} fallback={<div className="cardmenu__bannertitle clamp-2">{content.title}</div>} />
      </div>
      <p className="cardmenu__facts">
        {facts.map((part) => (
          <span key={part}>{part}</span>
        ))}
        {rating != null ? (
          <span>
            <span aria-hidden="true">⭐</span> {rating.toFixed(1)} <span className="sr-only">IMDb Rating</span>
          </span>
        ) : null}
      </p>
    </>
  );
}
