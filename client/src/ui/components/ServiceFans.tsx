import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useProviders } from "../../domain/registry";
import { streamingServiceById } from "../../domain/streamingServices";
import { routes } from "../../lib/routes";
import { playSound } from "../../lib/sounds";
import { useAuth } from "../../state/auth";
import { useBlockedSet } from "../../state/blockedGenres";
import { useVisibleStreamingServices, useWatchedIds } from "../../state/hooks";
import { knownHand, serviceHand, type HandAsk } from "../../state/serviceHand";
import { ScrollRow } from "./ScrollRow";
import { fanLogoWidth, LOGOS } from "./serviceBrand";

/** How much of its place a poster takes across (`.fan__card` in screens.css has the same), with the little it grows when pointed at. */
const POSTER_SHARE = 0.49;

function Fan({ id }: { id: string }) {
  const providers = useProviders((s) => s.providers);
  const userId = useAuth((s) => s.user?.id) ?? "guest";
  const blocked = useBlockedSet();
  const watched = useWatchedIds();
  const place = useRef<HTMLAnchorElement>(null);
  const ask: HandAsk = { providers, userId, blocked, watched, width: 0 };
  const askNow = useRef(ask);
  askNow.current = ask;
  const [near, setNear] = useState(false);
  const [posters, setPosters] = useState<string[] | null>(() => knownHand(ask, id));

  useEffect(() => {
    const el = place.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return undefined;
    }
    // services further along the row, or a row still below the screen, ask for nothing yet
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "300px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return undefined;
    let live = true;
    const width = (place.current?.clientWidth ?? 0) * POSTER_SHARE * (window.devicePixelRatio || 1);
    void serviceHand({ ...askNow.current, width }, id).then((hand) => live && setPosters(hand));
    return () => {
      live = false;
    };
  }, [near, id, providers, userId, blocked]);

  const name = streamingServiceById(id)?.name ?? id;
  return (
    <Link ref={place} to={routes.streaming(id)} className="fan" aria-label={`${name} titles`} draggable={false} onClick={() => playSound("click")}>
      <span className="fan__hand" aria-hidden="true">
        {/* the middle card is the last one drawn, so it lies on top */}
        {[1, 2, 0].map((at) => (
          <span key={at} className="fan__card" data-at={at}>
            {posters?.[at] ? <img src={posters[at]} alt="" referrerPolicy="no-referrer" decoding="async" draggable={false} /> : null}
          </span>
        ))}
      </span>
      <span className="fan__logo">{LOGOS[id] ? <img src={LOGOS[id]} alt="" style={{ width: fanLogoWidth(id) }} decoding="async" draggable={false} /> : <span>{name}</span>}</span>
    </Link>
  );
}

/**
 * Home's streaming services (modern layout, wider than a phone): each one three of its titles' posters held like a hand of cards, with its logo below. The
 * hand opens under the mouse or the keyboard's focus; pressing it opens the service's page. Shown are the services the person has not turned off
 * (Settings → Home Rows), in their order. Phones and the original layout have the tiles (StreamingTiles.tsx).
 */
export function ServiceFans() {
  const services = useVisibleStreamingServices();
  if (services.length === 0) return null;
  return (
    <section className="row fans" aria-label="Streaming services">
      <h2 className="row__title">Streaming services</h2>
      <ScrollRow label="Streaming services" className="row__scroller fans__strip hide-scroll" contentKey={services.join(",")} centerOn=".fan__hand" role="list">
        {services.map((id) => (
          <div role="listitem" key={id} className="fans__cell">
            <Fan id={id} />
          </div>
        ))}
      </ScrollRow>
    </section>
  );
}
