import { useRef, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { ServicePreview } from "../../state/servicePreview";
import { streamingServiceById } from "../../domain/streamingServices";
import { formatRuntime } from "../../lib/format";
import { routes } from "../../lib/routes";
import { playSound } from "../../lib/sounds";
import { stashDetailPreview } from "../../state/pendingDetail";
import { ArcButton } from "./Buttons";
import { InfoIcon, PlayIcon } from "./HeroIcons";
import { ScrollRow } from "./ScrollRow";
import { barColor, barLogoWidth, LOGOS } from "./serviceBrand";
import type { ServiceChannel } from "./useServiceChannel";

/** The mouse rests this long on a service before the card changes, so moving across the bar does not set it off. */
const POINT_MS = 160;

/**
 * The streaming services inside Home's featured card (modern layout, wider than a phone): one bar along its lower edge with the ones the person has not
 * turned off (Settings → Home Rows), in their order. Pointing at one, or reaching it with the keyboard, turns the whole card into a title from that service;
 * pressing it opens the service's page. A finger cannot point, so there the first tap shows the title and the second opens the page.
 */
export function ServicesBar({ services, channel }: { services: readonly string[]; channel: ServiceChannel }) {
  const touch = useRef(false);
  return (
    <div
      className="svcbar"
      data-spatial-line="true" // the arrow keys reach it from any column, before the buttons above it
      style={{ "--svc-n": services.length } as CSSProperties}
      onPointerLeave={(event) => {
        if (event.pointerType !== "mouse") return;
        // up to the buttons of the title on show: services brushed on the way do not count
        if (channel.shown) channel.cancel("service");
        else channel.point(null);
      }}
      // a finger moving along the bar scrolls it; it does not change the featured title
      onTouchStart={(event) => event.stopPropagation()}
      onTouchEnd={(event) => event.stopPropagation()}
    >
      <ScrollRow label="Streaming services" ariaLabel="Streaming services" className="svcbar__strip hide-scroll" contentKey={services.join(",")} role="list">
        {services.map((id) => {
          const name = streamingServiceById(id)?.name ?? id;
          return (
            <div role="listitem" key={id} className="svcbar__cell">
              <Link
                to={routes.streaming(id)}
                className="svcbar__item"
                aria-label={`${name} titles`}
                data-on={channel.active === id}
                style={{ "--svc": barColor(id) } as CSSProperties}
                draggable={false}
                onPointerEnter={(event) => event.pointerType === "mouse" && channel.point(id, POINT_MS)}
                // Back to Home with the mouse still resting here: the page was made anew under it, so no "enter" comes, only its next movement
                onPointerMove={(event) => event.pointerType === "mouse" && channel.point(id, POINT_MS)}
                onPointerDown={(event) => (touch.current = event.pointerType !== "mouse")}
                onFocus={(event) => event.currentTarget.matches(":focus-visible") && channel.point(id, POINT_MS)}
                onClick={(event) => {
                  playSound("click");
                  if (touch.current && channel.active !== id) {
                    event.preventDefault();
                    channel.point(id);
                  }
                  touch.current = false;
                }}
              >
                {LOGOS[id] ? <img src={LOGOS[id]} alt="" style={{ width: barLogoWidth(id) }} decoding="async" draggable={false} /> : <span>{name}</span>}
              </Link>
            </div>
          );
        })}
      </ScrollRow>
    </div>
  );
}

/**
 * The title of the service pointed at, over the featured one: its picture, "Popular on Netflix", its name and the buttons. From one service to the next only the
 * picture (`under` is the one being faded over) and the words change; the shade over the picture stays, so the browser does not draw it anew each time.
 */
export function ServiceTitle({ preview, under, leaving }: { preview: ServicePreview; under: ServicePreview | null; leaving: boolean }) {
  const navigate = useNavigate();
  const { content, service } = preview;
  const name = streamingServiceById(service)?.name ?? service;
  const providerId = content.providerId;
  const facts = [content.type === "TV_SHOW" ? "Show" : "Movie", content.genres[0]?.name, content.year, content.ageRating, content.runtimeMinutes ? formatRuntime(content.runtimeMinutes) : null, content.rating != null ? `★ ${content.rating.toFixed(1)}` : null].filter(Boolean);
  const openDetail = () => {
    if (!providerId) return;
    stashDetailPreview(content);
    navigate(routes.detail(providerId, content.type, content.id, content.title));
  };
  const passive = leaving ? ({ "aria-hidden": true, inert: "" } as Record<string, unknown>) : {};
  return (
    <div className="hero__channel" data-leaving={leaving ? "true" : undefined} {...passive}>
      {[under, preview].map((p) => (p ? <img key={p.service} className="hero__chpicture" src={p.picture} alt="" referrerPolicy="no-referrer" /> : null))}
      <div className="hero__chshade" />
      <div className="hero__content" key={service}>
        <p className="hero__from hero-shadow">Popular on {name}</p>
        <h2 className={content.logoUrl ? "hero__title" : "hero__title t-display-md hero-shadow clamp-2"}>
          {content.logoUrl ? <img className="hero__logo" src={content.logoUrl} alt={content.title} referrerPolicy="no-referrer" /> : content.title}
        </h2>
        <p className="hero__meta hero-shadow">
          {facts.map((part) => (
            <span key={part}>{part}</span>
          ))}
        </p>
        <div className="hero__actions">
          <ArcButton text={`Open ${name}`} icon={null} variant="light" className="hero__play" to={routes.streaming(service)} />
          <ArcButton text="Play" icon={<PlayIcon />} className="hround" onClick={() => providerId && navigate(routes.sources(providerId, content.type, content.id))} />
          <ArcButton text="More Info" icon={<InfoIcon />} className="hround" onClick={openDetail} />
        </div>
      </div>
    </div>
  );
}
