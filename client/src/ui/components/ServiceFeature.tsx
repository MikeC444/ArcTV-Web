import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { MdInfoOutline, MdPlayArrow } from "react-icons/md";
import { useNavigate } from "react-router-dom";
import { withoutBlocked } from "../../domain/blockedGenres";
import { SERVICE_FEATURES, type FeatureTile, type ServiceFeature as Feature } from "../../domain/serviceFeatures";
import type { Content, ContentType } from "../../domain/types";
import { routes } from "../../lib/routes";
import { useBlockedSet } from "../../state/blockedGenres";
import { useCardMenu } from "../../state/cardMenu";
import { useCardTarget } from "../../state/cardTarget";
import { stashDetailPreview } from "../../state/pendingDetail";
import { fetchNewEpisodes, fetchServiceGroup, type GroupContent, type NewEpisode } from "../../state/serviceGroups";
import { ArcButton } from "./Buttons";
import { Picture, metahub } from "./HomePanel";
import { ScrollRow } from "./ScrollRow";
import { Shimmer } from "./Skeletons";
import { Surface } from "./Surface";

const SPOTLIGHT_MS = 8000;
const CAROUSEL_MS = 3000;
const DAY = 24 * 60 * 60_000;

interface Props {
  service: string;
  /** What the page is set to show ("" = everything). */
  kind: "" | ContentType;
  providerId: string | null;
  /** The chosen group of titles, listed below the row. */
  group: string | null;
  onGroup: (group: string | null) => void;
}

/** The row that only this service has, as Netflix has its Top 10: Disney+'s brands, the BBC's channels, Crunchyroll's week of new episodes. Nothing when there is none, or it cannot be had. */
export function ServiceFeature({ service, kind, providerId, group, onGroup }: Props) {
  const feature = Object.hasOwn(SERVICE_FEATURES, service) ? SERVICE_FEATURES[service] : undefined;
  if (!feature || !providerId || (kind && feature.kind && feature.kind !== kind)) return null;
  const props = { service, providerId, group, onGroup };
  if ("tiles" in feature) return <TileRow {...props} feature={feature} />;
  if ("group" in feature) return <TitlesRow {...props} feature={feature} />;
  return <EpisodesRow {...props} feature={feature} />;
}

type RowProps<F> = Omit<Props, "kind" | "providerId"> & { providerId: string; feature: F };

function Section({ feature, extra, busy, children }: { feature: Feature; extra?: ReactNode; busy?: boolean; children: ReactNode }) {
  return (
    <section className="svcf" data-look={feature.look} aria-label={feature.title} aria-busy={busy || undefined}>
      <div className="svcf__head">
        <h2 className="svcpage__title">{feature.title}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

/* ── Tiles: brands, universes, channels, fears ── */

function TileRow({ service, providerId, group, onGroup, feature }: RowProps<Extract<Feature, { tiles: FeatureTile[] }>>) {
  // the first one's titles are fetched ahead: it opens at once, and a server that cannot list them leaves the row out
  const [off, setOff] = useState(false);
  const { id } = feature.tiles[0]!;
  const type = feature.kind ?? "MOVIE";
  useEffect(() => {
    let left = false;
    void fetchServiceGroup(service, id, type, 1, providerId).then((page) => !left && setOff(!page.available));
    return () => {
      left = true;
    };
  }, [service, id, type, providerId]);
  if (off) return null;
  return (
    <Section feature={feature}>
      <div className="svcf__grid" style={{ "--n": feature.tiles.length } as CSSProperties}>
        {feature.tiles.map((tile) => (
          <Tile key={tile.id} tile={tile} on={group === tile.id} onGroup={onGroup} />
        ))}
      </div>
    </Section>
  );
}

function Tile({ tile, on, onGroup }: { tile: FeatureTile; on: boolean; onGroup: Props["onGroup"] }) {
  return (
    <Surface className="svcf__tile" ariaLabel={tile.note ? `${tile.name}: ${tile.note}` : tile.name} ariaPressed={on} dataAttrs={{ tile: tile.id, on }} style={{ "--tint": tile.tint } as CSSProperties} onClick={() => onGroup(on ? null : tile.id)}>
      <Picture className="svcf__art" sources={[metahub("background", tile.art)]} />
      <span className="svcf__mark" aria-hidden="true">
        {tile.logo ? <Picture className="svcf__logo" sources={[metahub("logo", tile.art)]} fallback={<b>{tile.name}</b>} /> : <Mark tile={tile} />}
      </span>
      {tile.note ? (
        <span className="svcf__note" aria-hidden="true">
          {tile.note}
        </span>
      ) : null}
    </Surface>
  );
}

/** A name in letters that look the part. */
function Mark({ tile }: { tile: FeatureTile }) {
  if (tile.name.startsWith("BBC "))
    return (
      <>
        <span className="svcf__bbc">
          <i>B</i>
          <i>B</i>
          <i>C</i>
        </span>
        <b>{tile.name.slice(4)}</b>
      </>
    );
  return <b>{tile.name}</b>;
}

/* ── Titles: HBO's cards, Prime's spotlight, Apple's carousel, Peacock's box sets ── */

const COUNT = { cards: 3, spotlight: 4, carousel: 8, boxsets: 10 };

function TitlesRow({ service, providerId, group, onGroup, feature }: RowProps<Extract<Feature, { group: string }>>) {
  const blocked = useBlockedSet();
  const [page, setPage] = useState<{ available: boolean; items: GroupContent[] } | null>(null);
  useEffect(() => {
    let left = false;
    void fetchServiceGroup(service, feature.group, "TV_SHOW", 1, providerId).then((p) => !left && setPage(p));
    return () => {
      left = true;
    };
  }, [service, feature.group, providerId]);
  const items = useMemo(() => withoutBlocked(page?.items ?? [], blocked).slice(0, COUNT[feature.look]), [page, blocked, feature.look]);
  if (page && items.length < COUNT[feature.look] && items.length < 3) return null;
  const all = feature.all ? (
    <button type="button" className="svcf__all" aria-pressed={group === feature.group} onClick={() => onGroup(group === feature.group ? null : feature.group)}>
      {group === feature.group ? "Show everything" : "See all"}
    </button>
  ) : null;
  return (
    <Section feature={feature} extra={all} busy={!page}>
      {!page ? (
        <div className="svcf__wait" aria-hidden="true">
          <Shimmer height="100%" radius="calc(18 * var(--dp))" />
        </div>
      ) : feature.look === "cards" ? (
        <div className="svcf__grid" style={{ "--n": items.length + (feature.tile ? 1 : 0) } as CSSProperties}>
          {items.map((c) => (
            <TitleCard key={c.id} content={c} />
          ))}
          {feature.tile ? <Tile tile={feature.tile} on={group === feature.tile.id} onGroup={onGroup} /> : null}
        </div>
      ) : feature.look === "spotlight" ? (
        <Spotlight items={items} />
      ) : feature.look === "carousel" ? (
        <Carousel items={items} label={feature.title} />
      ) : (
        <ScrollRow label={feature.title} className="row__scroller hide-scroll svcf__strip" contentKey={items.length} centerOn=".svcf__box" role="list">
          {items.map((c) => (
            <div key={c.id} role="listitem" className="svcf__set">
              <BoxSet content={c} />
            </div>
          ))}
        </ScrollRow>
      )}
    </Section>
  );
}

const wide = (c: Content) => [c.backdropUrl, metahub("background", c.id), c.posterUrl];
const label = (c: Content) => `${c.title}${c.year ? ` (${c.year})` : ""}`;
const Logo = ({ content }: { content: Content }) => <Picture className="svcf__logo" sources={[metahub("logo", content.id)]} fallback={<b className="svcf__name clamp-2">{content.title}</b>} />;

/** The parts every picture of a title shares: it opens the title, and holding it or right-clicking opens its menu. */
function useOpen(content: Content) {
  const openMenu = useCardMenu((s) => s.open);
  return { to: useCardTarget(content, false), onClick: () => stashDetailPreview(content), onLongPress: (element: HTMLElement) => openMenu(content, element), ariaLabel: label(content), dataAttrs: { contentId: content.id } };
}

function TitleCard({ content }: { content: Content }) {
  return (
    <Surface {...useOpen(content)} className="svcf__tile svcf__title">
      <Picture className="svcf__art" sources={wide(content)} />
      <span className="svcf__mark" aria-hidden="true">
        <Logo content={content} />
      </span>
    </Surface>
  );
}

const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/** One large picture with a list beside it. It moves on by itself until it is pointed at or used. */
function Spotlight({ items }: { items: Content[] }) {
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(calm);
  const shown = items[index] ?? items[0]!;
  useEffect(() => {
    if (held || items.length < 2) return undefined;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % items.length), SPOTLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [index, held, items.length]);
  const facts = ["TV Show", shown.year, shown.genres[0]?.name].filter(Boolean).join("  ·  ");
  const providerId = shown.providerId!;
  return (
    <div className="svcf__spot" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(calm())} onFocus={() => setHeld(true)}>
      <div className="svcf__big">
        <Picture key={shown.id} className="svcf__art" sources={wide(shown)} />
        <div className="svcf__say">
          <Logo key={shown.id} content={shown} />
          <h3 className="sr-only">{shown.title}</h3>
          <p>{facts}</p>
          <div className="svcf__acts">
            <ArcButton text="Play" ariaLabel={`Play ${shown.title}`} icon={<MdPlayArrow />} variant="light" onClick={() => navigate(routes.sources(providerId, shown.type, shown.id))} />
            <ArcButton
              text="More info"
              ariaLabel={`More info about ${shown.title}`}
              icon={<MdInfoOutline />}
              onClick={() => {
                stashDetailPreview(shown);
                navigate(routes.detail(providerId, shown.type, shown.id, shown.title));
              }}
            />
          </div>
        </div>
      </div>
      <div className="svcf__list" role="group" aria-label="Choose a show">
        {items.map((c, i) => (
          <button key={c.id} type="button" aria-pressed={i === index} onClick={() => setIndex(i)}>
            <Picture className="svcf__thumb" sources={wide(c)} />
            <span className="clamp-2">{c.title}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Very large pictures, one in the middle and the next ones looking in at the sides, around and around. It goes on by itself while it is not pointed at or used with the keyboard. */
function Carousel({ items, label: name }: { items: Content[]; label: string }) {
  const [index, setIndex] = useState(0);
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const count = items.length;
  const held = pointed || focused;
  useEffect(() => {
    if (held || count < 2 || calm()) return undefined;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % count), CAROUSEL_MS);
    return () => window.clearTimeout(timer);
  }, [index, held, count]);
  return (
    <div
      className="svcf__ring"
      role="group"
      aria-roledescription="carousel"
      aria-label={name}
      onPointerEnter={() => setPointed(true)}
      onPointerLeave={() => setPointed(false)}
      onFocus={(event) => setFocused((event.target as HTMLElement).matches(":focus-visible"))}
      onBlur={() => setFocused(false)}
    >
      <div className="svcf__slides">
        {items.map((c, i) => {
          const half = Math.floor(count / 2);
          const at = ((i - index + half + count) % count) - half; // how many places from the middle
          return <Slide key={c.id} content={c} at={at} onChoose={() => setIndex(i)} />;
        })}
      </div>
      <div className="svcf__dots" aria-hidden="true">
        {items.map((c, i) => (
          <i key={c.id} data-on={i === index} />
        ))}
      </div>
    </div>
  );
}

function Slide({ content, at, onChoose }: { content: Content; at: number; onChoose: () => void }) {
  const open = useOpen(content);
  const asideAtPress = useRef(false); // pressing one at the side brings it to the middle; only the middle one opens
  const near = Math.abs(at) <= 1;
  return (
    <div
      className="svcf__slide"
      data-at={at}
      style={{ "--at": at } as CSSProperties}
      {...(near ? {} : { inert: "" as unknown as boolean, "aria-hidden": true })}
      onPointerDown={() => {
        asideAtPress.current = at !== 0;
      }}
      onFocus={(event) => at !== 0 && (event.target as HTMLElement).matches(":focus-visible") && onChoose()}
      onClickCapture={(event) => {
        if (!asideAtPress.current) return;
        asideAtPress.current = false;
        event.preventDefault();
        event.stopPropagation();
        onChoose();
      }}
    >
      <Surface {...open} className="svcf__tile svcf__title">
        <Picture className="svcf__art" sources={wide(content)} />
        <span className="svcf__mark" aria-hidden="true">
          <Logo content={content} />
          <span className="svcf__about clamp-2">{content.description}</span>
        </span>
      </Surface>
    </div>
  );
}

/** A long-running series as a box set: posters behind one another, and how many seasons there are. */
function BoxSet({ content }: { content: GroupContent }) {
  const open = useOpen(content);
  return (
    <Surface {...open} className="svcf__boxset" ariaLabel={`${label(content)}, ${content.seasonCount ?? 0} seasons`}>
      <span className="svcf__box">
        <Picture className="svcf__art" sources={[content.posterUrl, metahub("poster", content.id)]} />
      </span>
      <span className="svcf__count" aria-hidden="true">
        <b>{content.seasonCount}</b>
        <span>seasons</span>
        <small className="clamp-2">{content.title}</small>
      </span>
    </Surface>
  );
}

/* ── New episodes: Crunchyroll's week, Hulu's last few days ── */

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
export const mondayOf = (d: Date): Date => addDays(d, -((d.getDay() + 6) % 7));

/** The best-known shows first, each once, with its newest episode. */
export function oncePerShow(episodes: readonly NewEpisode[]): NewEpisode[] {
  const newest = new Map<string, NewEpisode>();
  for (const e of episodes) {
    const had = newest.get(e.content.id);
    if (!had || e.airs > had.airs) newest.set(e.content.id, e);
  }
  return [...newest.values()].sort((a, b) => b.weight - a.weight);
}

const number = (e: NewEpisode) => (e.season > 999 ? `Episode ${e.number ?? ""}`.trim() : `S${e.season}${e.number ? ` E${e.number}` : ""}`); // some shows count their seasons in years
const time = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function EpisodesRow({ service, providerId, feature }: RowProps<Extract<Feature, { look: "week" | "episodes" }>>) {
  const blocked = useBlockedSet();
  const [now] = useState(() => new Date());
  const from = feature.look === "week" ? mondayOf(now) : addDays(now, -6);
  const day = isoDay(from);
  const [found, setFound] = useState<NewEpisode[] | null | undefined>(undefined);
  useEffect(() => {
    let left = false;
    void fetchNewEpisodes(service, day, providerId).then((list) => !left && setFound(list));
    return () => {
      left = true;
    };
  }, [service, day, providerId]);
  const list = useMemo(() => {
    const allowed = new Set(withoutBlocked((found ?? []).map((e) => e.content), blocked));
    return (found ?? []).filter((e) => allowed.has(e.content));
  }, [found, blocked]);
  if (found !== undefined && list.length === 0) return null;
  const source = (
    <a className="svcf__source" href="https://www.tvmaze.com" target="_blank" rel="noreferrer">
      Air times from TVmaze
    </a>
  );
  return (
    <Section feature={feature} extra={source} busy={!found}>
      {!found ? (
        <div className="svcf__wait" aria-hidden="true">
          <Shimmer height="100%" radius="calc(18 * var(--dp))" />
        </div>
      ) : feature.look === "week" ? (
        <Week episodes={list} monday={from} now={now} />
      ) : (
        <Latest episodes={list} now={now} />
      )}
    </Section>
  );
}

/** Monday to Sunday with each day's best-known new episode; pressing a day shows all of that day's. */
function Week({ episodes, monday, now }: { episodes: NewEpisode[]; monday: Date; now: Date }) {
  const [open, setOpen] = useState<number | null>(null);
  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const date = addDays(monday, i);
        const key = isoDay(date);
        return { key, today: key === isoDay(now), name: date.toLocaleDateString([], { weekday: "short" }), long: date.toLocaleDateString([], { weekday: "long" }), list: oncePerShow(episodes.filter((e) => isoDay(e.airs) === key)) };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [episodes, isoDay(monday), now],
  );
  const chosen = open === null ? null : days[open]!;
  // where the week is wider than the window (tablets), it starts at today
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current;
    const today = el?.querySelector<HTMLElement>('[data-today="true"]');
    if (el && today && el.scrollWidth > el.clientWidth) el.scrollLeft += today.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - today.offsetWidth) / 2;
  }, []);
  return (
    <>
      <div className="svcf__scroll" ref={strip}>
        <div className="svcf__days" role="group" aria-label="Days">
          {days.map((d, i) => (
            <button key={d.key} type="button" data-today={d.today} aria-pressed={open === i} disabled={d.list.length === 0} aria-label={`${d.today ? "Today" : d.long}, ${d.list.length} new`} onClick={() => setOpen(open === i ? null : i)}>
              {d.today ? "Today" : d.name}
              {d.list.length ? <small>{d.list.length}</small> : null}
            </button>
          ))}
        </div>
        {chosen ? null : (
          <div className="svcf__week">
            {days.map((d) => (d.list[0] ? <DayCard key={d.key} episode={d.list[0]} now={now} /> : <div key={d.key} className="svcf__none">Nothing new</div>))}
          </div>
        )}
      </div>
      {chosen ? (
        <ScrollRow label={chosen.long} className="row__scroller hide-scroll svcf__strip svcf__strip--day" contentKey={chosen.key} resetKey={chosen.key} centerOn=".svcf__tile" role="list">
          {chosen.list.map((e) => (
            <div key={e.content.id} role="listitem" className="svcf__cell">
              <DayCard episode={e} now={now} />
            </div>
          ))}
        </ScrollRow>
      ) : null}
    </>
  );
}

function DayCard({ episode, now }: { episode: NewEpisode; now: Date }) {
  const { content, airs } = episode;
  const open = useOpen(content);
  const when = airs <= now ? "Out now" : time(airs);
  return (
    <Surface {...open} className="svcf__tile svcf__day" ariaLabel={`${content.title}, ${number(episode)}, ${when}`}>
      <Picture className="svcf__art" sources={[content.posterUrl, metahub("poster", content.id)]} />
      <span className="svcf__what" aria-hidden="true">
        <b className="clamp-2">{content.title}</b>
        <span>{`${number(episode)}  ·  ${when}`}</span>
      </span>
    </Surface>
  );
}

const LATEST = 12;

/** The newest episode of each show that came out in the last few days, the most recent day first. */
export function latest(episodes: readonly NewEpisode[], now: Date): Array<NewEpisode & { when: string; fresh: boolean }> {
  return oncePerShow(episodes.filter((e) => e.airs <= now && e.airs.getTime() > addDays(now, -6).getTime()))
    .slice(0, LATEST)
    .map((e) => {
      const ago = Math.round((addDays(now, 0).getTime() - addDays(e.airs, 0).getTime()) / DAY);
      return { ...e, fresh: ago === 0, ago, when: ago === 0 ? "Today" : ago === 1 ? "Yesterday" : e.airs.toLocaleDateString([], { weekday: "long" }) };
    })
    .sort((a, b) => a.ago - b.ago || b.weight - a.weight);
}

function Latest({ episodes, now }: { episodes: NewEpisode[]; now: Date }) {
  const list = useMemo(() => latest(episodes, now), [episodes, now]);
  return (
    <ScrollRow label="New episodes" className="row__scroller hide-scroll svcf__strip" contentKey={list.length} centerOn=".svcf__tile" role="list">
      {list.map((e) => (
        <div key={e.content.id} role="listitem" className="svcf__ep">
          <EpisodeCard episode={e} />
        </div>
      ))}
    </ScrollRow>
  );
}

function EpisodeCard({ episode }: { episode: NewEpisode & { when: string; fresh: boolean } }) {
  const { content, when, fresh } = episode;
  const open = useOpen(content);
  return (
    <>
      <Surface {...open} className="svcf__tile svcf__title" ariaLabel={`${content.title}, ${number(episode)}, ${when}`}>
        <Picture className="svcf__art" sources={[metahub("background", content.id), content.posterUrl]} />
        <span className="svcf__when" data-fresh={fresh}>
          {when}
        </span>
      </Surface>
      <p aria-hidden="true">
        <b className="clamp-1">{content.title}</b>
        <span>{number(episode)}</span>
      </p>
    </>
  );
}
