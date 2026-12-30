import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { MdAdd, MdCheck, MdInfo, MdPause, MdPlayArrow, MdTheaters } from "react-icons/md";
import { useNavigate } from "react-router-dom";
import type { Content, HomeSection } from "../../domain/types";
import { formatRuntime } from "../../lib/format";
import { sharpBackdrop } from "../../lib/imageSize";
import { preloadHero } from "../../lib/preload";
import { useWideLayout } from "../../lib/useWideLayout";
import { backdropColor, toCss } from "../../lib/washColor";
import { routes } from "../../lib/routes";
import { useHome } from "../../state/homeData";
import { usePickedForYou } from "../../state/recommendations";
import { useAuth } from "../../state/auth";
import { useTrailer } from "../../state/trailer";
import { useAccountAction, useSavedIds, useVisibleStreamingServices } from "../../state/hooks";
import { useMyList } from "../../state/myList";
import { stashDetailPreview } from "../../state/pendingDetail";
import { ArcButton, IconButton } from "../components/Buttons";
import { ServicesBar, ServiceTitle } from "../components/HeroServices";
import { AddedIcon, AddIcon, InfoIcon, PlayIcon, TrailerIcon } from "../components/HeroIcons";
import { LazyRow } from "../components/LazyRow";
import { HomeGlow } from "../components/HomeGlow";
import { StreamingTiles } from "../components/StreamingTiles";
import { useServiceChannel } from "../components/useServiceChannel";
import { HeroSkeleton, HomeSkeleton } from "../components/Skeletons";
import { FullScreenError, HomeEmptyState } from "../components/States";

const HERO_ROTATE_MS = 5000;
const HERO_SLIDE_MS = 650;
/** The mouse may leave the card for this long before a service's title gives way to the featured ones again. */
const CHANNEL_STAYS_MS = 400;
/** A service's title has been on show this long before the light around the card takes its colours. */
const LIGHT_FOLLOWS_MS = 700;
const NO_SERVICES: string[] = [];

/** The next title slides in from the right (and the old one out to the left); picking an EARLIER title with the dots slides the other way. */
type Leaving = { index: number; dir: "next" | "prev" };

/**
 * ui/home/HeroSection.kt — the rotating featured title. On anything wider than a phone it is one large rounded card that at rest shows only the
 * title and a line of facts; hovering it (or moving keyboard focus into it) opens the description and the buttons. Touch screens, which cannot
 * hover, always show them. Phones, and the original layout, keep the full-width hero. The dots jump to a title. The card also holds the streaming
 * services, and shows a title of the one pointed at (HeroServices.tsx).
 */
function Hero({ items, onPicture }: { items: Content[]; onPicture: (url: string | null) => void }) {
  const modern = useWideLayout();
  const navigate = useNavigate();
  const saved = useSavedIds();
  const toggle = useAccountAction(useMyList((s) => s.toggle));
  const signedIn = useAuth((s) => s.status === "signedIn");
  const openTrailer = useAccountAction((videoId: string | null) => {
    if (videoId) window.open(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, "_blank", "noopener,noreferrer");
  });
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  const [dir, setDir] = useState<"next" | "prev">("next");
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  // The slide show moves by itself, so it must be stoppable (WCAG 2.2.2): a pause button, and it also waits while the pointer or keyboard focus
  // is inside the hero. People who ask their device for reduced motion start paused.
  const [paused, setPaused] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true);
  const [engaged, setEngaged] = useState(false);
  // the streaming services along the card's lower edge; pointing at one shows a title of it over the featured ones, which wait meanwhile
  const visibleServices = useVisibleStreamingServices();
  const services = modern ? visibleServices : NO_SERVICES;
  const channel = useServiceChannel(services);
  const onService = channel.active !== null;
  const swipe = useRef<{ x: number; y: number } | null>(null);

  // fetch every hero picture ahead of its turn (the first at once, the rest one after another), so a slide never waits on a download
  useEffect(() => preloadHero(items), [items]);

  const goTo = (target: number, direction: "next" | "prev") => {
    channel.point(null);
    if (items.length < 2 || target === index) return;
    setLeaving({ index, dir: direction });
    setDir(direction);
    setIndex(target);
  };

  // advance every few seconds; any change of title (automatic or from the dots) restarts the wait
  useEffect(() => {
    if (items.length <= 1 || paused || engaged || onService) return;
    const timer = window.setTimeout(() => goTo((index + 1) % items.length, "next"), HERO_ROTATE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, index, paused, engaged, onService]);
  useEffect(() => {
    if (leaving === null) return;
    const timer = window.setTimeout(() => setLeaving(null), HERO_SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  const current = items[index % items.length];
  // the light behind the hero follows the title on show
  const serviceBackdrop = (!channel.leaving && channel.shown?.content.backdropUrl) || null;
  const currentBackdrop = serviceBackdrop ?? current?.backdropUrl ?? null;
  useEffect(() => {
    if (!serviceBackdrop) return onPicture(currentBackdrop);
    // going along the services does not change the light at each of them, only the one that is stayed on
    const timer = window.setTimeout(() => onPicture(serviceBackdrop), LIGHT_FOLLOWS_MS);
    return () => window.clearTimeout(timer);
  }, [serviceBackdrop, currentBackdrop, onPicture]);
  // one trailer lookup per slide, made when it comes into view (visitors without an account are asked to sign in when they press the button)
  const trailer = useTrailer(current, signedIn);
  if (!current) return null;

  const slide = (item: Content, anim: string | undefined, isCurrent: boolean) => {
    const providerId = item.providerId;
    const isSaved = saved.has(item.id);
    const rating = item.rating != null ? item.rating.toFixed(1) : null;
    const facts = [item.year, item.ageRating, item.runtimeMinutes ? formatRuntime(item.runtimeMinutes) : null].filter(Boolean);
    const genre = item.genres[0]?.name;
    const openDetail = () => {
      if (!providerId) return;
      stashDetailPreview(item);
      navigate(routes.detail(providerId, item.type, item.id, item.title));
    };
    const play = () => providerId && navigate(routes.sources(providerId, item.type, item.id));
    const playTrailer = () => openTrailer(trailer.kind === "found" ? trailer.value : null);
    const noTrailer = isCurrent && signedIn && trailer.kind !== "found";
    const trailerNote = isCurrent && signedIn && trailer.kind === "notFound" ? "No trailer found for this title" : undefined;
    // the slide on its way out is only a picture: hidden from assistive tech and not interactive
    const passive = isCurrent && !channel.shown ? {} : ({ "aria-hidden": true, inert: "" } as Record<string, unknown>);
    return (
      <div key={isCurrent ? item.id : `${item.id}-leaving`} className="hero__slide" data-anim={anim} {...passive}>
        <div className="hero__layer">
          {item.backdropUrl ? <img src={sharpBackdrop(item.backdropUrl) ?? item.backdropUrl} alt="" referrerPolicy="no-referrer" onError={(e) => { if (e.currentTarget.src !== item.backdropUrl) e.currentTarget.src = item.backdropUrl!; }} data-loaded={loaded[item.id] ? "true" : "false"} onLoad={() => setLoaded((l) => ({ ...l, [item.id]: true }))} /> : null}
        </div>
        <div className="hero__scrim-x" />
        <div className="hero__scrim-y" />
        <div className="hero__content">
          {item.logoUrl ? (
            <h1 className="hero__title">
              <img className="hero__logo" src={item.logoUrl} alt={item.title} referrerPolicy="no-referrer" />
            </h1>
          ) : (
            <h1 className="t-display-md hero-shadow clamp-2">{item.title}</h1>
          )}
          <p className="hero__meta hero-shadow">
            {/* phones have a genre line of their own, and the wide card shows the rating as a chip (see the CSS) */}
            <span className="hero__metakind">{[item.type === "TV_SHOW" ? "Show" : "Movie", genre].filter(Boolean).map((part) => <span key={part}>{part}</span>)}</span>
            {facts.map((part) => <span key={part}>{part}</span>)}
            {rating ? <span className="hero__metarating">{`★ ${rating}`}</span> : null}
          </p>
          {item.genres.length ? <p className="hero__genres hero-shadow">{item.genres.map((g) => g.name).join("  ·  ")}</p> : null}
          <div className="hero__more">
            <div className="hero__moreclip" data-spatial-fold="true">
              <div className="hero__morepad">
                {item.description ? <p className="hero__desc hero-shadow clamp-3">{item.description}</p> : null}
                {modern ? (
                  <div className="hero__actions">
                    <ArcButton text="Play" icon={<PlayIcon />} variant="light" className="hero__play" dataAttrs={isCurrent ? { autofocus: true } : undefined} onClick={play} />
                    <ArcButton text="More Info" icon={<InfoIcon />} className="hround" onClick={openDetail} />
                    <ArcButton text="Trailer" icon={<TrailerIcon />} className="hround" disabled={noTrailer} title={trailerNote} onClick={playTrailer} />
                    <ArcButton text="My List" icon={isSaved ? <AddedIcon /> : <AddIcon />} className="hround" ariaLabel={isSaved ? "Remove from My List" : "Add to My List"} onClick={() => toggle(item)} />
                  </div>
                ) : (
                  <div className="hero__actions">
                    <ArcButton text="Play" icon={<MdPlayArrow />} variant="light" dataAttrs={isCurrent ? { autofocus: true } : undefined} onClick={play} />
                    <ArcButton
                      text="Trailer"
                      icon={<MdTheaters />}
                      className="hero__trailer"
                      disabled={noTrailer}
                      title={trailerNote}
                      onClick={playTrailer}
                    />
                    <span className="hero__act" data-act="list">
                      <IconButton icon={isSaved ? <MdCheck /> : <MdAdd />} label={isSaved ? "Remove from My List" : "Add to My List"} onClick={() => toggle(item)} />
                      <span className="hero__actlabel" aria-hidden="true">
                        My List
                      </span>
                    </span>
                    <span className="hero__act" data-act="info">
                      <IconButton
                        icon={<MdInfo />}
                        label="More Info"
                        onClick={openDetail}
                      />
                      <span className="hero__actlabel" aria-hidden="true">
                        Info
                      </span>
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        {genre || rating ? (
          <div className="hero__chips">
            {genre ? <span className="hero__chip"><span aria-hidden="true">🍿</span> In the mood for {genre}?</span> : null}
            {rating ? <span className="hero__chip"><span aria-hidden="true">⭐</span> {rating} on IMDb</span> : null}
          </div>
        ) : null}
      </div>
    );
  };

  const leavingItem = leaving ? items[leaving.index] : undefined;
  return (
    <section
      className={modern ? "hero hero--card" : "hero"}
      data-expanded={engaged && !onService}
      data-services={services.length > 0 ? "true" : undefined}
      data-channel={channel.shown && !channel.leaving ? "true" : undefined}
      aria-label="Featured"
      onMouseEnter={() => {
        setEngaged(true);
        channel.warm();
        channel.cancel("leave"); // back before the service's title gave way: it stays
      }}
      onMouseLeave={() => {
        setEngaged(false);
        channel.point(null, CHANNEL_STAYS_MS);
      }}
      onFocusCapture={(event) => {
        setEngaged(true);
        channel.warm();
        channel.cancel("leave");
        // on from the bar while its service has no title on show: the featured title and its buttons open as usual
        if (!channel.shown && !event.target.closest(".svcbar")) channel.point(null);
      }}
      onBlurCapture={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setEngaged(false);
        channel.point(null, CHANNEL_STAYS_MS);
      }}
      // swipe left / right to change title (the dots are small targets on a phone)
      onTouchStart={(event) => {
        const t = event.touches[0];
        swipe.current = t ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchEnd={(event) => {
        const from = swipe.current;
        const t = event.changedTouches[0];
        swipe.current = null;
        if (!from || !t || items.length < 2) return;
        const dx = t.clientX - from.x;
        if (Math.abs(dx) < 50 || Math.abs(t.clientY - from.y) > 40) return;
        if (dx < 0) goTo((index + 1) % items.length, "next");
        else goTo((index - 1 + items.length) % items.length, "prev");
      }}
    >
      {leaving && leavingItem ? slide(leavingItem, `out-${leaving.dir}`, false) : null}
      {slide(current, leaving ? `in-${dir}` : undefined, true)}
      {channel.shown ? <ServiceTitle preview={channel.shown} under={channel.under} leaving={channel.leaving} /> : null}
      {services.length > 0 ? <ServicesBar services={services} channel={channel} /> : null}
      {items.length > 1 ? (
        <div className="hero__dots" role="group" aria-label="Featured titles">
          <button type="button" className="hero__pause" aria-label={paused ? "Start the automatic slide show" : "Pause the automatic slide show"} onClick={() => setPaused((p) => !p)}>
            {paused ? <MdPlayArrow aria-hidden="true" /> : <MdPause aria-hidden="true" />}
          </button>
          {items.map((c, i) => (
            <button key={c.id} type="button" className="hero__dot" data-active={i === index} aria-label={`Show ${c.title}, ${i + 1} of ${items.length}`} aria-current={i === index ? "true" : undefined} onClick={() => goTo(i, i < index ? "prev" : "next")} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** The light behind the full-width hero: one soft colour, taken from the picture on show. A picture without a readable colour leaves the page neutral. */
function HomeWash({ url }: { url: string | null }) {
  const [wash, setWash] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (!url) setWash(null);
    else void backdropColor(url).then((c) => live && setWash(c ? toCss(c) : null));
    return () => {
      live = false;
    };
  }, [url]);
  return <div className="home__wash" aria-hidden="true" data-on={wash ? "true" : "false"} style={wash ? ({ "--wash": wash } as CSSProperties) : undefined} />;
}

/** "Picked for you" goes right after Continue Watching (or first when there is none). */
function withPicked(sections: HomeSection[], picked: HomeSection | null): HomeSection[] {
  if (!picked) return sections;
  const at = sections[0]?.style === "CONTINUE_WATCHING" ? 1 : 0;
  return [...sections.slice(0, at), picked, ...sections.slice(at)];
}

export function Home() {
  const { state, reload } = useHome();
  const picked = usePickedForYou(state.kind === "success" ? state.pool : undefined);
  useEffect(() => {
    document.title = "Arc TV";
  }, []);

  const wide = useWideLayout();
  const [picture, setPicture] = useState<string | null>(null);
  const hero = state.kind === "success" ? state.hero : null;
  const pictures = useMemo(() => (hero ?? []).map((item) => item.backdropUrl), [hero]);
  const rows = state.kind === "success" ? withPicked(state.sections, picked.section) : [];
  const tilesAt = rows[0]?.style === "CONTINUE_WATCHING" ? 1 : 0;
  if (state.kind === "loading") return <HomeSkeleton />;
  if (state.kind === "error") return <FullScreenError message={state.message} onRetry={reload} />;
  if (state.kind === "empty") return <div style={{ paddingTop: "var(--nav-h)" }}><HomeEmptyState /></div>;
  return (
    <div className={wide ? "home home--modern" : "home"}>
      {state.heroPending ? <HeroSkeleton /> : <Hero items={state.hero} onPicture={setPicture} />}
      {wide ? <HomeGlow url={picture} upcoming={pictures} /> : <HomeWash url={picture} />}
      <div className="home__rows">
        {/* the streaming services are inside the featured card; without one they are a row of their own, as on a phone and in the original layout, where they sit
            above "Picked for you" (after Continue Watching when there is one) */}
        {wide && !state.heroPending && state.hero.length === 0 ? <StreamingTiles /> : null}
        {rows.map((section, index) => (
          <Fragment key={section.id}>
            {!wide && index === tilesAt ? <StreamingTiles /> : null}
            <LazyRow section={section} eager={index < 3} panels={wide} />
          </Fragment>
        ))}
      </div>
    </div>
  );
}
