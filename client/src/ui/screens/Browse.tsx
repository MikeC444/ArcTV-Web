import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MdBookmarkBorder, MdCheckCircleOutline, MdExtension, MdMovie } from "react-icons/md";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { GENRE_OPTIONS } from "../../domain/genreOptions";
import { activeProviders, useProviders } from "../../domain/registry";
import type { Content, ContentType } from "../../domain/types";
import { distinctBy, interleave, shuffled } from "../../lib/format";
import { routes } from "../../lib/routes";
import { streamingServiceById } from "../../domain/streamingServices";
import { groupHeading } from "../../domain/serviceFeatures";
import { useGroupPager } from "../../state/serviceGroups";
import { useWideLayout } from "../../lib/useWideLayout";
import { useAddonsReady, useHasAnime, useStreamingServices, useWatchedIds, withWatched } from "../../state/hooks";
import { withoutBlocked } from "../../domain/blockedGenres";
import { useBlockedSet } from "../../state/blockedGenres";
import { useMyList, type SavedListItem } from "../../state/myList";
import { useAuth } from "../../state/auth";
import { fetchServiceTitles } from "../../state/streamingTitles";
import { BackButton } from "../components/BackButton";
import { Pill } from "../components/Buttons";
import { ContentCard } from "../components/ContentCard";
import { GenrePicker } from "../components/GenrePicker";
import { SortPicker } from "../components/SortPicker";
import { HomeGlow } from "../components/HomeGlow";
import { PosterWall, PosterWallSkeleton, useSettle } from "../components/PosterWall";
import { ScrollRow } from "../components/ScrollRow";
import { BRAND, LOGOS } from "../components/serviceBrand";
import { ServiceFeature } from "../components/ServiceFeature";
import { ServiceRows } from "../components/ServiceRows";
import { SlideTabs } from "../components/SlideTabs";
import { TopTenRow } from "../components/TopTenRow";
import { GridSkeleton, PosterPlaceholder, WideGridSkeleton } from "../components/Skeletons";
import { EmptyState, FullScreenError } from "../components/States";

type SortMode = "FEATURED" | "HIGHEST_RATED" | "NEWEST";
const SORTS: Array<{ id: SortMode; label: string }> = [
  { id: "FEATURED", label: "Featured" },
  { id: "HIGHEST_RATED", label: "Highest Rated" },
  { id: "NEWEST", label: "Newest" },
];

export const sortContent = (items: Content[], sort: SortMode): Content[] =>
  sort === "FEATURED" ? items : items.slice().sort((a, b) => (sort === "HIGHEST_RATED" ? (b.rating ?? -1) - (a.rating ?? -1) : (b.year ?? -1) - (a.year ?? -1)));

interface Pager {
  items: Content[];
  status: "loading" | "loaded" | "error";
  /** False once every page has been read (nothing more will arrive by scrolling). */
  hasMore: boolean;
  loadMore(): void;
  retry(): void;
}

/**
 * What each Movies / TV / genre page has loaded so far (kept until the site is reloaded): coming Back from a title finds the
 * same titles in the same order — including the pages loaded by scrolling — so the page can return to the exact spot.
 */
interface PagerSnapshot {
  items: Content[];
  page: number;
  hasMore: boolean;
  /** A service page: the next page of TMDB titles to read once its addons have no more (see loadMore). */
  tmdbPage?: number;
}
const pagerCache = new Map<string, PagerSnapshot>();

/** TypeBrowseViewModel / GenreResultsViewModel — first page from every provider, then "skip" pages as you scroll. */
function usePager(kind: { type: "type"; value: ContentType; genre?: string | null } | { type: "anime"; genre?: string | null } | { type: "service"; value: string } | { type: "genre"; value: string }): Pager {
  const providers = useProviders((s) => s.providers);
  const ready = useAddonsReady();
  const genreOfType = kind.type === "type" || kind.type === "anime" ? kind.genre ?? undefined : undefined; // the Movies / TV Shows / Anime drop-down
  const kindKey = `${kind.type}:${kind.type === "anime" ? "" : kind.value}:${genreOfType ?? ""}`;
  // a visitor's lists end sooner than an account's (see fetchServiceTitles), so signing in starts them anew
  const signedOut = useAuth((s) => s.status === "signedOut");
  const cacheKey = `${kindKey}|${providers.map((p) => p.id).join(",")}${signedOut ? "|visitor" : ""}`;
  const cachedAtStart = pagerCache.get(cacheKey);
  const [items, setItems] = useState<Content[]>(() => cachedAtStart?.items ?? []);
  const [status, setStatus] = useState<Pager["status"]>(cachedAtStart ? "loaded" : "loading");
  const [tick, setTick] = useState(0);
  const [more, setMore] = useState(cachedAtStart?.hasMore ?? true);
  const state = useRef({ page: 1, hasMore: true, loading: false, seen: new Set<string>(), gen: 0, items: [] as Content[], tmdbPage: 1 });

  useEffect(() => {
    const s = state.current;
    const gen = ++s.gen;
    s.page = 1;
    s.tmdbPage = 1;
    s.hasMore = true;
    setMore(true);
    s.loading = false;
    s.seen = new Set();
    const hit = pagerCache.get(cacheKey);
    if (hit) {
      s.page = hit.page;
      s.tmdbPage = hit.tmdbPage ?? 1;
      s.hasMore = hit.hasMore;
      setMore(hit.hasMore);
      s.items = hit.items;
      s.seen = new Set(hit.items.map((c) => c.id));
      setItems(hit.items);
      setStatus("loaded");
      return;
    }
    s.items = [];
    setItems([]);
    setStatus("loading");
    if (!ready) return;
    if (providers.length === 0) {
      setStatus("loaded");
      return;
    }
    void (async () => {
      const results = await Promise.all(
        providers.map(async (provider) => {
          try {
            if (kind.type === "type") return { ok: true as const, items: (await provider.getSectionsByType(kind.value, genreOfType)).flatMap((sec) => sec.items) };
            if (kind.type === "anime") return { ok: true as const, items: (await provider.getAnimeItems?.(genreOfType)) ?? [] };
            if (kind.type === "service") return { ok: true as const, items: (await provider.getServiceItems?.(kind.value)) ?? [] };
            return { ok: true as const, items: (await provider.getGenreSection(kind.value))?.items ?? [] };
          } catch {
            return { ok: false as const, items: [] as Content[] };
          }
        }),
      );
      if (gen !== s.gen) return;
      const anyFailed = results.some((r) => !r.ok);
      // movies/TV are a shuffled browse row; a genre interleaves providers so each addon is represented
      const merged = distinctBy(kind.type === "type" ? shuffled(results.flatMap((r) => r.items)) : interleave(results.map((r) => r.items)), (c) => c.id);
      merged.forEach((c) => s.seen.add(c.id));
      s.items = merged;
      if (merged.length > 0) pagerCache.set(cacheKey, { items: merged, page: s.page, hasMore: s.hasMore, tmdbPage: s.tmdbPage });
      setItems(merged);
      setStatus(merged.length > 0 ? "loaded" : anyFailed ? "error" : "loaded");
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providers, kindKey, cacheKey, tick, ready]);

  const loadMore = useCallback(() => {
    const s = state.current;
    if (s.loading || !s.hasMore || providers.length === 0) return;
    s.loading = true;
    const gen = s.gen;
    const page = s.page;
    void (async () => {
      const results = await Promise.all(
        providers.map((p) =>
          (kind.type === "type" ? p.getMoreItemsByType(kind.value, page, genreOfType) : kind.type === "anime" ? p.getMoreAnimeItems?.(page, genreOfType) ?? Promise.resolve([] as Content[]) : kind.type === "service" ? p.getMoreServiceItems?.(page, kind.value) ?? Promise.resolve([] as Content[]) : p.getMoreGenreItems(kind.value, page)).catch(() => [] as Content[]),
        ),
      );
      if (gen !== s.gen) return;
      let fresh = distinctBy(kind.type === "type" ? shuffled(results.flat()) : interleave(results), (c) => c.id).filter((c) => !s.seen.has(c.id));
      let exhausted = false;
      if (fresh.length === 0 && kind.type === "service") {
        // The addons have no more (Streaming Catalogs lists about 100 a catalogue), so carry on with TMDB's list for the service, a page of movies and of series at a time.
        const service = kind.value;
        const providerId = providers.find((p) => p.streamingServices?.().includes(service))?.id ?? null;
        for (let tries = 0; tries < 4 && fresh.length === 0 && providerId; tries++) {
          const at = s.tmdbPage;
          const [movies, shows] = await Promise.all([fetchServiceTitles(service, "MOVIE", at, providerId), fetchServiceTitles(service, "TV_SHOW", at, providerId)]);
          if (gen !== s.gen) return;
          if (!movies.available && !shows.available) break;
          s.tmdbPage++;
          fresh = distinctBy(interleave([movies.items, shows.items]), (c) => c.id).filter((c) => !s.seen.has(c.id));
          if (at >= Math.max(movies.totalPages, shows.totalPages)) {
            exhausted = true;
            break;
          }
        }
      }
      if (fresh.length === 0) s.hasMore = false;
      else {
        s.page++;
        fresh.forEach((c) => s.seen.add(c.id));
        s.items = [...s.items, ...fresh];
        setItems(s.items);
        if (exhausted) s.hasMore = false;
      }
      pagerCache.set(cacheKey, { items: s.items, page: s.page, hasMore: s.hasMore, tmdbPage: s.tmdbPage });
      setMore(s.hasMore);
      s.loading = false;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providers, kindKey, cacheKey]);

  return {
    items,
    status,
    hasMore: more,
    loadMore,
    retry: () => {
      pagerCache.delete(cacheKey);
      setTick((t) => t + 1);
    },
  };
}

const PLACEHOLDERS = 24; // whole rows at 2, 3, 4, 6 or 8 across

/** Grid + infinite-scroll sentinel shared by Movies, TV Shows, Genre results and My List. */
/** `placeholders`: grey poster shapes after the last title while more are still to come, so the page can be scrolled ahead of what has loaded. */
export function ContentGrid({ items, onLoadMore, placeholders = false }: { items: Content[]; onLoadMore?: () => void; placeholders?: boolean }) {
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !onLoadMore) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onLoadMore(), { rootMargin: "600px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [onLoadMore, items.length]);
  return (
    <>
      <div className="grid" role="list">
        {items.map((content) => (
          <div role="listitem" key={content.id} style={{ display: "contents" }}>
            <ContentCard content={content} />
          </div>
        ))}
        {/* the grey shapes carry on in the cells after the last title; the first one is the trigger, so the next page starts loading as it comes near */}
        {placeholders ? Array.from({ length: PLACEHOLDERS }, (_, i) => <PosterPlaceholder key={`ph${i}`} innerRef={i === 0 ? sentinel : undefined} />) : null}
      </div>
      {placeholders ? null : <div ref={sentinel} style={{ height: 1 }} aria-hidden="true" />}
      <div style={{ height: "calc(48 * var(--dp))" }} />
    </>
  );
}

function Page({ title, children, filters, back, headExtra, intro }: { title: string; children: ReactNode; filters?: ReactNode; back?: string; headExtra?: ReactNode; intro?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Arc TV`;
  }, [title]);
  return (
    <div className="page">
      {back ? <div className="page__back"><BackButton fallback={back} /></div> : null}
      <div className="page__head">
        <h1 className="t-display-md page__title">{title}</h1>
        {headExtra}
      </div>
      {intro}
      {filters ? <div className="page__filters">{filters}</div> : null}
      {children}
    </div>
  );
}

function CatalogPage({ title, pager, emptyMessage, back, headExtra, intro, rows = false, exclude, placeholders = false }: { title: string; pager: Pager; emptyMessage: string; back?: string; headExtra?: ReactNode; intro?: ReactNode; rows?: boolean; exclude?: ReadonlySet<string> | null; placeholders?: boolean }) {
  const watched = useWatchedIds();
  const [sort, setSort] = useState<SortMode>("FEATURED");
  const navigate = useNavigate();
  const blocked = useBlockedSet();
  const items = useMemo(() => sortContent(withoutBlocked(pager.items, blocked), sort).filter((c) => !exclude?.has(c.id)).map((c) => withWatched(c, watched)), [pager.items, sort, watched, blocked, exclude]);

  // the Netflix page keeps its own page (and so its Top 10, which starts loading at once) while the titles load, with grey wide cells in place of them; they also
  // wait for the Top 10 (`exclude` is null until it has answered), so it does not pull ten titles out of the list once it is on screen
  if (rows && (pager.status === "loading" || (pager.status === "loaded" && exclude === null)))
    return (
      <Page title={title} back={back} headExtra={headExtra} intro={intro}>
        <WideGridSkeleton />
      </Page>
    );
  if (pager.status === "loading") return <GridSkeleton title={title} back={back} headExtra={headExtra} />;
  if (pager.status === "error") return <div className="page"><FullScreenError message="Couldn't reach your installed addons. Check your connection and try again." onRetry={pager.retry} /></div>;
  if (activeProviders().length === 0)
    return (
      <Page title={title} back={back} headExtra={headExtra}>
        <EmptyState icon={<MdExtension size={48} />} title="No addons installed" message="Install an addon to bring movies and TV shows into Arc TV." actionLabel="Browse Addons" actionIcon={<MdExtension />} onAction={() => navigate(routes.settings("addons"))} />
      </Page>
    );
  return (
    <Page
      title={title}
      back={back}
      headExtra={headExtra}
      intro={intro}
      filters={items.length > 0 && !rows ? SORTS.map((s) => <Pill key={s.id} label={s.label} selected={sort === s.id} large onClick={() => setSort(s.id)} dataAttrs={{ autofocus: s.id === "FEATURED" }} />) : undefined}
    >
      {items.length === 0 ? <p className="page__empty">{emptyMessage}</p> : rows ? <ServiceRows items={items} onLoadMore={pager.hasMore ? pager.loadMore : undefined} more={pager.hasMore} /> : <ContentGrid items={items} onLoadMore={pager.loadMore} placeholders={placeholders && pager.hasMore} />}
    </Page>
  );
}

/**
 * Movies / TV Shows with the genre drop-down. The chosen genre lives in the address (?genre=Action), so going Back from a title returns to the
 * same filtered list, and a filtered list can be shared; choosing replaces the address rather than adding a history step.
 */
function TypeScreen({ title, type }: { title: string; type: ContentType }) {
  const wide = useWideLayout();
  const [params, setParams] = useSearchParams();
  const requested = params.get("genre");
  const blockedGenres = useBlockedSet();
  const options = useMemo(() => GENRE_OPTIONS[type].filter((g) => !blockedGenres.has(g.toLowerCase())), [type, blockedGenres]);
  const genre = requested && options.includes(requested) ? requested : null;
  const pager = usePager({ type: "type", value: type, genre });
  const choose = (g: string | null) => setParams(g ? { genre: g } : {}, { replace: true });
  const emptyMessage = genre ? `No ${genre} ${title.toLowerCase()} found right now.` : "Nothing to show here right now.";
  if (wide) return <WallPage title={title} pager={pager} genres={options} genre={genre} onGenre={choose} emptyMessage={emptyMessage} />;
  return <CatalogPage title={title} pager={pager} headExtra={<GenrePicker genres={options} value={genre} onChange={choose} />} emptyMessage={emptyMessage} />;
}

const ALL_GENRES = "";

/** Movies / TV Shows on anything wider than a phone. */
function WallPage({ title, pager, genres, genre, onGenre, emptyMessage }: { title: string; pager: Pager; genres: string[]; genre: string | null; onGenre: (genre: string | null) => void; emptyMessage: string }) {
  const watched = useWatchedIds();
  const blocked = useBlockedSet();
  const navigate = useNavigate();
  const [sort, setSort] = useState<SortMode>("FEATURED");
  const items = useMemo(() => sortContent(withoutBlocked(pager.items, blocked), sort).map((c) => withWatched(c, watched)), [pager.items, sort, watched, blocked]);
  const tabs = useMemo(() => [{ id: ALL_GENRES, label: "All genres" }, ...genres.map((g) => ({ id: g, label: g }))], [genres]);
  const loading = pager.status === "loading";
  const noAddons = !loading && activeProviders().length === 0;
  const instead = noAddons ? (
    <EmptyState icon={<MdExtension size={48} />} title="No addons installed" message="Install an addon to bring movies and TV shows into Arc TV." actionLabel="Browse Addons" actionIcon={<MdExtension />} onAction={() => navigate(routes.settings("addons"))} />
  ) : loading ? (
    <PosterWallSkeleton />
  ) : pager.status === "error" ? (
    <FullScreenError message="Couldn't reach your installed addons. Check your connection and try again." onRetry={pager.retry} />
  ) : items.length === 0 ? (
    <p className="page__empty">{emptyMessage}</p>
  ) : null;
  return (
    <WallLayout
      title={title}
      sort={noAddons ? null : <SlideTabs label="Sort by" options={SORTS} value={sort} onChange={setSort} className="stabs--sort" />}
      tabs={noAddons ? null : <SlideTabs label="Genre" options={tabs} value={genre ?? ALL_GENRES} onChange={(g) => onGenre(g || null)} className="stabs--genres" primary />}
      items={items}
      listKey={`${genre}|${sort}`}
      loading={loading}
      onLoadMore={pager.loadMore}
      instead={instead}
    />
  );
}

/** How long the background takes from one title's colours to the next's. */
const WALL_FADE_MS = 2200;
const NONE_UPCOMING: readonly string[] = [];

interface WallLayoutProps {
  title: string;
  sort: ReactNode;
  tabs: ReactNode;
  items: Content[];
  /** Which list this is: another one starts at the light of its own first title. */
  listKey: string;
  /** The titles are on their way: the light stays as it is. */
  loading?: boolean;
  onLoadMore?: () => void;
  /** Shown in place of the posters. */
  instead: ReactNode;
}

/** Movies, TV Shows and My List on anything wider than a phone: the sort at the right of the heading, a line of choices, and a wall of posters, lit by the one last pointed at. */
function WallLayout({ title, sort, tabs, items, listKey, loading, onLoadMore, instead }: WallLayoutProps) {
  const [lit, setLit] = useState<{ listKey: string; content: Content } | null>(null);
  const onSettle = useCallback((content: Content) => setLit({ listKey, content }), [listKey]);
  useEffect(() => {
    document.title = `${title} · Arc TV`;
  }, [title]);
  const light = lit?.listKey === listKey ? lit.content : items[0];
  const url = light?.posterUrl ?? light?.backdropUrl ?? null; // the poster: it is all one sees of a title here, and its landscape picture is often in quite other colours
  const last = useRef(url);
  if (url || !loading) last.current = url;
  return (
    <div className="wallpage">
      <HomeGlow url={last.current} upcoming={NONE_UPCOMING} fadeMs={WALL_FADE_MS} />
      <div className="wallpage__head">
        <h1>{title}</h1>
        {sort}
      </div>
      {tabs ? (
        <ScrollRow label={`${title} choices`} contentKey={title} className="wallpage__genres hide-scroll">
          {tabs}
        </ScrollRow>
      ) : null}
      {instead ?? <PosterWall key={listKey} items={items} onLoadMore={onLoadMore} onSettle={onSettle} />}
    </div>
  );
}

/**
 * The Anime tab: the anime catalogues of every installed addon that has them, in the order the addons rank them (not shuffled), with the genres those
 * catalogues list. The tab only exists while such an addon is installed, so opening the address without one goes Home.
 */
export function AnimeScreen() {
  const ready = useAddonsReady();
  const hasAnime = useHasAnime();
  const providers = useProviders((s) => s.providers);
  const [params, setParams] = useSearchParams();
  const requested = params.get("genre");
  const blockedGenres = useBlockedSet();
  const options = useMemo(() => [...new Set(providers.flatMap((p) => p.animeGenres?.() ?? []))].filter((g) => !blockedGenres.has(g.toLowerCase())).sort((a, b) => a.localeCompare(b)), [providers, blockedGenres]);
  const genre = requested && options.includes(requested) ? requested : null;
  const pager = usePager({ type: "anime", genre });
  if (ready && !hasAnime) return <Navigate to={routes.home} replace />;
  const picker = options.length > 0 ? <GenrePicker genres={options} value={genre} onChange={(g) => setParams(g ? { genre: g } : {}, { replace: true })} /> : undefined;
  return <CatalogPage title="Anime" pager={pager} headExtra={picker} emptyMessage={genre ? `No ${genre} anime found right now.` : "Your anime addons didn't return any titles right now."} />;
}
const KINDS: Array<{ id: "" | ContentType; label: string }> = [
  { id: "", label: "All" },
  { id: "MOVIE", label: "Movies" },
  { id: "TV_SHOW", label: "TV Shows" },
];

/** A streaming service's page on anything wider than a phone: its logo in its own light, All / Movies / TV Shows and the sort, the row only it has (Netflix's Top 10, Disney+'s brands…), and a wall of posters. */
function ServiceWall({ service, name, pager: everything, topTen, onTopTen }: { service: string; name: string; pager: Pager; topTen: ReadonlySet<string> | null; onTopTen: (ids: ReadonlySet<string> | null) => void }) {
  const watched = useWatchedIds();
  const blocked = useBlockedSet();
  const [params, setParams] = useSearchParams(); // the kind and the chosen group are in the address, so Back from a title returns to them
  const kind = KINDS.find((k) => k.id !== "" && k.id === params.get("type"))?.id ?? "";
  const change = (key: "type" | "group", value: string | null) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const asked = params.get("group");
  const chosen = groupHeading(service, name, asked);
  const providerId = useProviders((s) => s.providers.find((p) => p.streamingServices?.().includes(service))?.id ?? null);
  const groupPager = useGroupPager(service, chosen ? asked : null, providerId);
  const pager: Pager = chosen ? groupPager : everything;
  const [sort, setSort] = useState<SortMode>("FEATURED");
  useEffect(() => {
    document.title = `${name} · Arc TV`;
  }, [name]);
  const ranked = service === "netflix" && kind === ""; // the Top 10 mixes both kinds
  const items = useMemo(
    () => sortContent(withoutBlocked(pager.items, blocked), sort).filter((c) => (kind === "" || c.type === kind) && !(ranked && topTen?.has(c.id))).map((c) => withWatched(c, watched)),
    [pager.items, blocked, sort, kind, ranked, topTen, watched],
  );
  // a page of titles may hold none of the chosen kind: a new function each time asks for the next one
  const { loadMore, hasMore } = pager;
  const total = pager.items.length;
  const onLoadMore = useCallback(() => void (total && loadMore()), [loadMore, total]);
  const brand = BRAND[service];
  const logo = LOGOS[service];
  // the page glows in the service's own colour, until a picture has been pointed at for a while: then in that one's
  const listKey = `${chosen}|${kind}|${sort}`;
  const [lit, setLit] = useState<{ listKey: string; url: string } | null>(null);
  const light = lit?.listKey === listKey ? lit.url : null;
  const onPicture = useCallback((url: string) => setLit({ listKey, url }), [listKey]);
  const onSettle = useCallback((c: Content) => {
    const url = c.posterUrl ?? c.backdropUrl;
    if (url) onPicture(url);
  }, [onPicture]);
  const onPoint = useSettle(onPicture);
  const point = (target: EventTarget) => onPoint((target as Element).closest(".card, .svcf__tile, .svcf__big, .svcf__boxset")?.querySelector<HTMLImageElement>(".card__img, .svcf__art")?.src ?? null);
  const waiting = pager.status === "loading" || (ranked && topTen === null); // titles are not taken out of the wall once they are on screen
  return (
    <div className="wallpage svcpage" style={brand?.glow ? ({ "--svc-light": brand.glow.join(", ") } as CSSProperties) : undefined}>
      <HomeGlow url={light} upcoming={NONE_UPCOMING} fadeMs={WALL_FADE_MS} />
      <div className="svcpage__light" data-lit={light !== null} aria-hidden="true" />
      <BackButton fallback={routes.home} className="svcpage__back" />
      <h1 className="svcpage__logo">{logo ? <img src={logo} alt={name} data-logo={brand?.onDark} draggable={false} /> : name}</h1>
      <div className="wallpage__head" data-spatial-line="true">
        <SlideTabs label="Show" options={KINDS} value={kind} onChange={(k) => change("type", k)} className="stabs--sort" primary />
        <SlideTabs label="Sort by" options={SORTS} value={sort} onChange={setSort} className="stabs--sort" />
      </div>
      <div onPointerOver={(event) => event.pointerType === "mouse" && point(event.target)} onPointerLeave={() => onPoint(null)} onFocus={(event) => event.target.matches(":focus-visible") && point(event.target)} onBlur={() => onPoint(null)}>
        {ranked ? <TopTenRow service={service} onTitles={onTopTen} /> : null}
        <ServiceFeature service={service} kind={kind} providerId={providerId} group={chosen ? asked : null} onGroup={(g) => change("group", g)} />
      </div>
      <h2 className="svcpage__title" aria-live="polite">{chosen ?? `${kind === "MOVIE" ? "Movies" : kind === "TV_SHOW" ? "TV shows" : "Everything"} on ${name}`}</h2>
      {waiting ? (
        <PosterWallSkeleton />
      ) : pager.status === "error" ? (
        <FullScreenError message={chosen ? "Couldn't load these titles. Check your connection and try again." : "Couldn't reach your installed addons. Check your connection and try again."} onRetry={pager.retry} />
      ) : items.length === 0 && (!hasMore || total === 0) ? (
        <p className="page__empty">{chosen ? `No ${kind === "MOVIE" ? "movies" : kind === "TV_SHOW" ? "TV shows" : "titles"} here right now.` : `Your addons didn't return any ${name} ${kind === "MOVIE" ? "movies" : kind === "TV_SHOW" ? "TV shows" : "titles"} right now.`}</p>
      ) : (
        <PosterWall key={listKey} items={items} onLoadMore={hasMore ? onLoadMore : undefined} onSettle={onSettle} more={hasMore} />
      )}
      {chosen && !hasMore ? <p className="svcpage__credit">Where to watch: JustWatch, through TMDB.</p> : null}
    </div>
  );
}

/**
 * One streaming service's page (Netflix, Disney+ ...): the catalogues of every installed addon that has one for it, in the order the addon ranks them.
 * The tile that leads here only exists while such an addon is installed, so opening the address without one goes Home.
 */
export function StreamingServiceScreen() {
  const { service = "" } = useParams();
  const ready = useAddonsReady();
  const wide = useWideLayout();
  const available = useStreamingServices();
  const known = streamingServiceById(service);
  const pager = usePager({ type: "service", value: service });
  const [topTen, setTopTen] = useState<ReadonlySet<string> | null>(null);
  // a Top 10 that is slow must not hold the page up
  useEffect(() => {
    const timer = window.setTimeout(() => setTopTen((t) => t ?? new Set()), 6000);
    return () => window.clearTimeout(timer);
  }, []);
  if (!known || (ready && !available.includes(service))) return <Navigate to={routes.home} replace />;
  if (wide) return <ServiceWall service={known.id} name={known.name} pager={pager} topTen={topTen} onTopTen={setTopTen} />;
  return <CatalogPage title={known.name} pager={pager} back={routes.home} emptyMessage={`Your addons didn't return any ${known.name} titles right now.`} placeholders intro={known.id === "netflix" ? <TopTenRow service={known.id} onTitles={setTopTen} /> : undefined} rows={known.id === "netflix"} exclude={known.id === "netflix" ? topTen : undefined} />;
}
export const MoviesScreen = () => <TypeScreen title="Movies" type="MOVIE" />;
export const TvShowsScreen = () => <TypeScreen title="TV Shows" type="TV_SHOW" />;

type ListSort = "RECENT" | "TITLE" | "HIGHEST_RATED" | "NEWEST";
const LIST_SORTS: Array<{ id: ListSort; label: string }> = [
  { id: "RECENT", label: "Recently Added" },
  { id: "TITLE", label: "A–Z" },
  { id: "HIGHEST_RATED", label: "Highest Rated" },
  { id: "NEWEST", label: "Newest" },
];

const LIST_FILTERS: Array<{ id: "ALL" | "WATCHED"; label: string }> = [
  { id: "ALL", label: "All" },
  { id: "WATCHED", label: "Watched" },
];

const sortSaved = (items: SavedListItem[], sort: ListSort): SavedListItem[] => {
  const recent = items.slice().reverse();
  if (sort === "RECENT") return recent;
  if (sort === "TITLE") return recent.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
  if (sort === "HIGHEST_RATED") return recent.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
  return recent.sort((a, b) => (b.year ?? -1) - (a.year ?? -1));
};

/** MyListScreen.kt — All / Watched filter, sorted by recently added (default), A–Z, rating or year. */
export function MyListScreen() {
  const items = useMyList((s) => s.items);
  const [filter, setFilter] = useState<"ALL" | "WATCHED">("ALL");
  const [sort, setSort] = useState<ListSort>("RECENT");
  const content = useMemo<Content[]>(() => {
    const filtered = filter === "WATCHED" ? items.filter((i) => i.watched) : items;
    return sortSaved(filtered, sort).map(savedToContent);
  }, [items, filter, sort]);
  const wide = useWideLayout();
  const navigate = useNavigate();
  const emptyMessage = filter === "WATCHED" ? "Nothing watched yet. Titles you finish will show up here." : "Your list is empty. Add titles from a Detail page or Home's featured title to see them here.";
  if (wide)
    return (
      <WallLayout
        title="My List"
        sort={items.length ? <SlideTabs label="Sort by" options={LIST_SORTS} value={sort} onChange={setSort} className="stabs--sort" /> : null}
        tabs={<SlideTabs label="Show" options={LIST_FILTERS} value={filter} onChange={setFilter} className="stabs--genres" primary />}
        items={content}
        listKey={`${filter}|${sort}`}
        instead={
          content.length ? null : filter === "WATCHED" ? (
            <EmptyState icon={<MdCheckCircleOutline size={48} />} title="Nothing watched yet" message="Titles you finish will show up here." />
          ) : (
            <EmptyState icon={<MdBookmarkBorder size={48} />} title="Your list is empty" message="Add titles from their own page, from Home's featured title or from a poster's menu." actionLabel="Browse Movies" actionIcon={<MdMovie />} onAction={() => navigate(routes.movies)} />
          )
        }
      />
    );
  return (
    <Page
      title="My List"
      headExtra={<SortPicker<ListSort> options={LIST_SORTS} value={sort} onChange={setSort} />}
      filters={[
        <Pill key="ALL" label="All" selected={filter === "ALL"} large onClick={() => setFilter("ALL")} dataAttrs={{ autofocus: true }} />,
        <Pill key="WATCHED" label="Watched" selected={filter === "WATCHED"} large onClick={() => setFilter("WATCHED")} />,
      ]}
    >
      {content.length === 0 ? (
        <p className="page__empty">{emptyMessage}</p>
      ) : (
        <ContentGrid items={content} />
      )}
    </Page>
  );
}

const savedToContent = (item: SavedListItem): Content => ({
  id: item.id,
  type: item.type,
  title: item.title,
  description: "",
  posterUrl: item.posterUrl,
  backdropUrl: item.backdropUrl,
  year: item.year,
  rating: item.rating,
  providerId: item.providerId,
  genres: [],
  cast: [],
  seasons: [],
  watched: item.watched,
});

