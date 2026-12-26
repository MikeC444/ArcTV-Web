import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { MdClose, MdHistory, MdSearch, MdSearchOff } from "react-icons/md";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { activeProviders } from "../../domain/registry";
import { bestMatch, plain, searchAnime, searchProviders, type AnimeSearchResults, type SearchResults } from "../../domain/search";
import { parseServiceQuery, type ServiceQuery } from "../../domain/serviceQuery";
import type { CatalogProvider } from "../../domain/provider";
import type { Content } from "../../domain/types";
import { distinctBy, interleave, pluralize } from "../../lib/format";
import { routes } from "../../lib/routes";
import { focusElement } from "../../lib/spatialNav";
import { useWideLayout } from "../../lib/useWideLayout";
import { withoutBlocked } from "../../domain/blockedGenres";
import { useAuth } from "../../state/auth";
import { useBlockedSet } from "../../state/blockedGenres";
import { stashDetailPreview } from "../../state/pendingDetail";
import { useRecentSearches } from "../../state/recentSearches";
import { sectionWithWatched, useStreamingServices, useWatchedIds } from "../../state/hooks";
import { LOOKUP_LIMIT, onService, serviceTitles, type OnService } from "../../state/whereToWatch";
import { ContentCard } from "../components/ContentCard";
import { SearchIdeas, SearchNames, SearchStart } from "../components/SearchWide";
import { WideTiles, WideTilesSkeleton } from "../components/WideTiles";
import { EmptyState, Spinner } from "../components/States";

type SearchState =
  | { kind: "idle" }
  | { kind: "searching" }
  /** `loading` while slower addons are still answering. */
  | { kind: "results"; query: string; anime: Content[]; movies: Content[]; tvShows: Content[]; loading: boolean; animeAsked: number; animeFailed: number; animeDone: boolean; service?: ServiceHits }
  | { kind: "none"; query: string }
  | { kind: "error"; message: string };

/** A search that named a streaming service: everything on it ("netflix"), or which of the titles found are on it ("stranger things netflix"). */
type ServiceHits = { asked: ServiceQuery } & ({ titles: Content[] } | { where: Map<string, OnService>; looked: boolean });
interface Section {
  title: string;
  items: Content[];
}
/** How many of a service's titles Search shows; its own page has them all. */
const SERVICE_TITLES = 60;
/** How long an ordinary word that is also a service ("max") waits to hear whether the whole search is a title ("mad max"). */
const TITLE_CHECK_MS = 2000;

const inOneList = (query: string, lists: Content[][]): Content[] => {
  const best = bestMatch(query, lists);
  return distinctBy([...(best ? [best] : []), ...interleave(lists)], (c) => c.id);
};

/** What to show, under which headings, for a search that named a service. */
function serviceSections(hits: ServiceHits, list: Content[], blocked: ReadonlySet<string>): Section[] {
  const { name, type } = hits.asked;
  const sections: Section[] =
    "titles" in hits
      ? [{ title: `${name} ${type === "MOVIE" ? "movies" : type === "TV_SHOW" ? "TV shows" : "movies & TV shows"}`, items: withoutBlocked(hits.titles, blocked).slice(0, SERVICE_TITLES) }, { title: "Titles with that name", items: list }]
      : (() => {
          const at = (where: OnService) => list.filter((c) => (hits.where.get(c.id) ?? "no") === where);
          const here = at("here");
          return here.length
            ? [{ title: `On ${name}`, items: here }, { title: "Other matches", items: list.filter((c) => !here.includes(c)) }]
            : [{ title: `On ${name} in other countries`, items: at("elsewhere") }, { title: "Other matches", items: at("no") }];
        })();
  return sections.filter((section) => section.items.length > 0);
}

/** Turns what the addons have said so far into what the screen shows. */
function toState(query: string, r: SearchResults, a: AnimeSearchResults, total: number, animeAsked: number): SearchState {
  const loading = r.pending > 0 || a.pending > 0;
  if (r.movies.length || r.tvShows.length || a.items.length)
    return { kind: "results", query, anime: a.items, movies: r.movies, tvShows: r.tvShows, loading, animeAsked, animeFailed: a.failed, animeDone: a.pending === 0 };
  if (loading) return { kind: "searching" };
  return total > 0 && r.failed === total ? { kind: "error", message: "Couldn't reach your installed addons. Check your connection and try again." } : { kind: "none", query };
}

const SEARCH_DELAY_MS = 250;
const SUGGESTION_COUNT = 5;

export function SearchScreen() {
  const [params, setParams] = useSearchParams();
  const urlQuery = params.get("q") ?? "";
  const [query, setQuery] = useState(urlQuery);
  const [state, setState] = useState<SearchState>({ kind: "idle" });
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const watched = useWatchedIds();
  const blocked = useBlockedSet();
  const blockedNow = useRef(blocked);
  blockedNow.current = blocked;
  const services = useStreamingServices();
  const navigate = useNavigate();
  const userId = useAuth((s) => s.user?.id);
  const recents = useRecentSearches((s) => s.items);
  const generation = useRef(0);
  const wide = useWideLayout();
  /** The title being pointed at, in the list or among the pictures (wide layout). */
  const [active, setActive] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // On a computer the page opens ready to type in (not when coming back to results, nor on touch, where it would bring up the keyboard).
  useEffect(() => {
    if (wide && !urlQuery && window.matchMedia?.("(hover: hover)").matches) input.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    useRecentSearches.getState().load();
  }, [userId]);

  /** Asks every addon for titles by a name; `show` hears after each answer, and last with everything. */
  const searchTitles = useCallback(async (providers: CatalogProvider[], q: string, show: (state: SearchState) => void) => {
    // Anime has its own line, asked only of the addons that have anime catalogues: without one there is never an anime line.
    const animeProviders = providers.filter((p) => p.hasAnimeSearch === true);
    let regular: SearchResults = { movies: [], tvShows: [], pending: providers.length, failed: 0 };
    let anime: AnimeSearchResults = { items: [], pending: animeProviders.length, failed: 0 };
    const publish = () => show(toState(q, regular, anime, providers.length, animeProviders.length));
    const [regularDone, animeDone] = await Promise.all([
      searchProviders(providers, q, (r) => {
        regular = r;
        publish();
      }),
      searchAnime(animeProviders, q, (r) => {
        anime = r;
        publish();
      }),
    ]);
    regular = regularDone;
    anime = animeDone;
    publish();
  }, []);

  /** A search that names a service. False when it turned out to be an ordinary one: a title with that word in it, or a service nothing is known of. */
  const searchService = useCallback(
    async (providers: CatalogProvider[], q: string, asked: ServiceQuery, live: () => boolean): Promise<boolean> => {
      if (asked.rest === "") {
        const all = await serviceTitles(providers, asked.service, blockedNow.current.size === 0);
        const titles = asked.type ? all.filter((c) => c.type === asked.type) : all;
        if (titles.length === 0) return false;
        const hits: ServiceHits = { asked, titles };
        const found = { kind: "results" as const, query: q, anime: [], movies: [], tvShows: [], loading: false, animeAsked: 0, animeFailed: 0, animeDone: true, service: hits };
        if (live()) setState({ ...found, loading: !asked.type });
        if (asked.type) return true;
        const called = (c: Content) => plain(c.title).includes(plain(q)) && !titles.slice(0, SERVICE_TITLES).some((t) => t.id === c.id);
        await searchTitles(providers, q, (next) => {
          if (!live()) return;
          setState(next.kind === "results" ? { ...next, anime: next.anime.filter(called), movies: next.movies.filter(called), tvShows: next.tvShows.filter(called), service: hits } : { ...found, loading: next.kind === "searching" });
        });
        return true;
      }
      if (asked.unsure) {
        const whole = plain(q);
        const isTitle = await new Promise<boolean>((resolve) => {
          const timer = window.setTimeout(() => resolve(false), TITLE_CHECK_MS);
          void searchProviders(providers, q, (r) => [...r.movies, ...r.tvShows].some((c) => plain(c.title).includes(whole)) && resolve(true)).finally(() => {
            window.clearTimeout(timer);
            resolve(false);
          });
        });
        if (isTitle || !live()) return false;
      }
      let latest: SearchState | null = null;
      const checks: Array<Promise<void>> = [];
      await searchTitles(providers, asked.rest, (next) => {
        latest = next;
        if (next.kind !== "results") return void (live() && next.kind !== "searching" && setState(next));
        const first = inOneList(asked.rest, [next.anime, next.movies, next.tvShows]).slice(0, LOOKUP_LIMIT);
        checks.push(
          onService(first, asked.service, providers).then((answer) => {
            if (live() && latest === next) setState({ ...next, animeAsked: 0, service: { asked, ...answer } });
          }),
        );
      });
      await Promise.all(checks);
      return true;
    },
    [searchTitles],
  );

  const submit = useCallback(
    async (value: string) => {
      const q = value.trim();
      if (q === "") return;
      const gen = ++generation.current;
      const live = () => gen === generation.current;
      const providers = activeProviders();
      if (providers.length === 0) return setState({ kind: "none", query: q });
      setState((prev) => (prev.kind === "results" ? { ...prev, loading: true } : { kind: "searching" })); // keep the old results up until the new ones arrive
      const asked = parseServiceQuery(q);
      if (asked && (await searchService(providers, q, asked, live))) return;
      if (live()) await searchTitles(providers, q, (next) => live() && setState(next));
    },
    [searchService, searchTitles],
  );

  useEffect(() => {
    document.title = "Search · Arc TV";
    if (urlQuery) void submit(urlQuery);
    // run once for a deep link / back navigation with ?q=
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Search as you type: wait for a short pause, and never for a single letter.
  const typedAt = useRef(false);
  // The router hands out a new setParams each time the address changes. As a dependency it ran the same search a second time, and that second
  // change of address took the page back to the top just as someone began to scroll the results.
  const putInUrl = useRef(setParams);
  putInUrl.current = setParams;
  useEffect(() => {
    if (!typedAt.current) return undefined;
    const q = query.trim();
    if (q === "") {
      generation.current++;
      setState({ kind: "idle" });
      putInUrl.current({}, { replace: true });
      return undefined;
    }
    if (q.length < 2) return undefined;
    const timer = window.setTimeout(() => {
      putInUrl.current({ q }, { replace: true });
      void submit(q);
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [query, submit]);

  const shown = useMemo(() => {
    if (state.kind !== "results") return { anime: [] as Content[], movies: [] as Content[], tvShows: [] as Content[] };
    return { anime: withoutBlocked(state.anime, blocked), movies: withoutBlocked(state.movies, blocked), tvShows: withoutBlocked(state.tvShows, blocked) };
  }, [state, blocked]);
  const service = state.kind === "results" ? state.service : undefined;
  // a search that named a service: its own headings, in every layout
  const sections = useMemo<Section[] | null>(() => {
    if (state.kind !== "results" || !state.service) return null;
    const { asked } = state.service;
    return serviceSections(state.service, inOneList(asked.rest || state.query, [shown.anime, shown.movies, shown.tvShows]), blocked);
  }, [state, shown, blocked]);
  const suggestions = useMemo(() => (sections ? sections.flatMap((s) => s.items) : [...shown.anime, ...shown.movies, ...shown.tvShows]).slice(0, SUGGESTION_COUNT), [sections, shown]);
  const animeIds = useMemo(() => new Set(shown.anime.map((c) => c.id)), [shown.anime]);
  // wide layout: everything in one wall, the best match first and then the kinds in turn
  const wall = useMemo(() => {
    if (sections) return sections.flatMap((s) => s.items);
    if (!wide || state.kind !== "results") return [];
    return inOneList(state.query, [shown.anime, shown.movies, shown.tvShows]);
  }, [wide, state, shown, sections]);
  // a phone lists the first matches over the page; the wide layout has its own list of names
  const showSuggestions = !wide && open && query.trim().length >= 2 && suggestions.length > 0;

  const change = (value: string) => {
    typedAt.current = true;
    setQuery(value);
    setOpen(true);
    setHighlight(-1);
  };
  const runNow = (value: string) => {
    const q = value.trim();
    if (q === "") return;
    typedAt.current = true;
    setQuery(q);
    setOpen(false);
    setParams({ q }, { replace: true });
    useRecentSearches.getState().add(q);
    void submit(q);
  };
  const pick = (content: Content) => {
    const providerId = content.providerId ?? "";
    if (!providerId) return;
    useRecentSearches.getState().add(query);
    stashDetailPreview(content);
    setOpen(false);
    navigate(routes.detail(providerId, content.type, content.id, content.title));
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const chosen = showSuggestions && highlight >= 0 ? suggestions[highlight] : undefined;
    if (chosen) pick(chosen);
    else runNow(query);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (wide) {
      // DOWN goes to the names under the field, RIGHT from the end of the text to the pictures, UP to the top bar
      const field = event.currentTarget;
      const to = event.key === "ArrowDown" ? ".searchpage .snames__item" : event.key === "ArrowUp" ? '.navitem[data-selected="true"]' : event.key === "ArrowRight" && field.selectionStart === field.value.length ? ".searchpage .card__surface" : null;
      const next = to ? document.querySelector<HTMLElement>(to) : null;
      if (!next) return;
      event.preventDefault();
      event.nativeEvent.stopPropagation();
      focusElement(next);
      return;
    }
    if (event.key === "Escape" && showSuggestions) {
      event.preventDefault();
      event.nativeEvent.stopPropagation();
      setOpen(false);
      return;
    }
    if (!showSuggestions || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
    event.preventDefault();
    event.nativeEvent.stopPropagation(); // keep the arrows for the list while it is open
    const last = suggestions.length - 1;
    setHighlight((h) => (event.key === "ArrowDown" ? (h >= last ? 0 : h + 1) : h <= 0 ? last : h - 1));
  };
  const clear = () => {
    typedAt.current = true;
    setQuery("");
    setOpen(false);
    document.getElementById("q")?.focus();
  };

  const hasResults = sections ? wall.length > 0 : shown.anime.length > 0 || shown.movies.length > 0 || shown.tvShows.length > 0;
  // said only when an addon that has anime was asked
  const noAnime =
    state.kind === "results" && !service && !shown.anime.length && state.animeAsked > 0 && state.animeDone ? (
      <section aria-label="Anime">
        <h2 className="t-title-lg search__heading">Anime</h2>
        <p className="c-text-2 t-body-md page__pad">
          {state.animeFailed >= state.animeAsked ? "Your anime addons didn't answer. Try again in a moment." : `No anime matched "${query.trim()}" in your anime addons.`}
        </p>
      </section>
    ) : null;
  const none = state.kind === "none" || (state.kind === "results" && !hasResults);
  const noResults = <EmptyState icon={<MdSearchOff size={48} />} title="No results" message={`Nothing found for "${state.kind === "none" ? state.query : query.trim()}". Try a different search.`} />;
  // under the results of a search that named a service: where to see all of it, or that the title is not on it, and whose information that is
  const notThere = state.kind === "results" && !state.loading && service && "where" in service && ![...service.where.values()].includes("here");
  const serviceNote = notThere ? <p className="c-text-2 t-body-md search__note page__pad" role="status">{`We couldn't find "${service.asked.rest}" on ${service.asked.name} in your country.`}</p> : null;
  const serviceEnd = !service ? null : "titles" in service ? (
    services.includes(service.asked.service) ? <p className="search__note page__pad"><Link className="linkbtn" to={routes.streaming(service.asked.service)}>See everything on {service.asked.name}</Link></p> : null
  ) : service.looked ? (
    <p className="c-text-3 t-body-sm search__note page__pad">Where to watch: JustWatch, through TMDB.</p>
  ) : null;
  const form = (
    <form className="search__bar" onSubmit={onSubmit} role="search">
      <div className="sbar" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOpen(false)}>
        <label className="sr-only" htmlFor="q">
          Search movies and TV shows
        </label>
        <div className="sbar__field">
          <MdSearch aria-hidden="true" />
          <input
            id="q"
            ref={input}
            className="sbar__input"
            type="search"
            {...(wide
              ? {}
              : {
                  role: "combobox",
                  "aria-expanded": showSuggestions,
                  "aria-controls": "search-suggestions",
                  "aria-activedescendant": showSuggestions && highlight >= 0 ? `suggestion-${highlight}` : undefined,
                  "aria-autocomplete": "list" as const,
                })}
            value={query}
            onChange={(e) => change(e.target.value)}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            placeholder="Search movies and TV shows"
            autoComplete="off"
            enterKeyHint="search"
            data-autofocus="true"
          />
          {query ? (
            <button type="button" className="sbar__clear" aria-label="Clear search" onClick={clear}>
              <MdClose aria-hidden="true" />
            </button>
          ) : null}
        </div>
        {showSuggestions ? (
          <ul className="sbar__list" id="search-suggestions" role="listbox" aria-label="Matching titles">
            {suggestions.map((c, i) => (
              <li
                key={c.id}
                id={`suggestion-${i}`}
                role="option"
                aria-selected={i === highlight}
                className="sbar__option"
                data-active={i === highlight || undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(c)}
                onMouseEnter={() => setHighlight(i)}
              >
                {c.posterUrl ? <img className="sbar__thumb" src={c.posterUrl} alt="" referrerPolicy="no-referrer" /> : <span className="sbar__thumb" />}
                <span className="sbar__title">{c.title}</span>
                <span className="sbar__meta">{animeIds.has(c.id) ? "Anime" : c.type === "MOVIE" ? "Movie" : "TV Show"}{c.year ? ` · ${c.year}` : ""}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </form>
  );

  if (wide)
    return (
      <div className="searchpage" onClickCapture={(e) => wall.length > 0 && (e.target as Element).closest(".snames__item, .card__surface") && useRecentSearches.getState().add(query)}>
        <h1 className="sr-only">Search</h1>
        <div className="searchpage__side">
          {form}
          <div className="searchpage__names hide-scroll">{state.kind === "idle" || none ? <SearchStart onSearch={runNow} /> : wall.length ? <SearchNames items={wall} active={active} onActive={setActive} /> : null}</div>
        </div>
        <div className="searchpage__main">
          {/* the results are far too much to read out as they change: one line says what there is */}
          <p className="sr-only" role="status">
            {state.kind === "searching" ? "Searching…" : wall.length && state.kind === "results" && !state.loading ? `${pluralize(wall.length, "result")} for ${state.query}` : ""}
          </p>
          {state.kind === "error" ? <p className="c-coral t-body-md" role="alert">{state.message}</p> : null}
          {state.kind === "searching" ? <WideTilesSkeleton /> : null}
          {none ? noResults : null}
          {serviceNote}
          {sections ? sections.map((s) => <WideTiles key={s.title} title={s.title} items={s.items} active={active} onActive={setActive} />) : wall.length ? <WideTiles title="Movies & TV Shows" items={wall} active={active} onActive={setActive} /> : null}
          {wall.length ? noAnime : null}
          {wall.length ? serviceEnd : null}
          {state.kind === "results" && state.loading ? (
            <div className="search__status">
              <Spinner small /> <span className="c-text-2 t-body-sm">Still checking other addons…</span>
            </div>
          ) : null}
          {state.kind === "idle" || none ? <SearchIdeas active={active} onActive={setActive} /> : null}
        </div>
      </div>
    );
  return (
    <div className="page">
      <h1 className="t-display-md page__title">Search</h1>
      {form}
      <div aria-live="polite">
        {state.kind === "idle" ? (
          <>
            {recents.length > 0 ? (
              <section className="recent page__pad" aria-labelledby="recent-title">
                <div className="recent__head">
                  <h2 id="recent-title" className="t-title-md">Recent searches</h2>
                  <button type="button" className="recent__clear" onClick={() => useRecentSearches.getState().clear()}>Clear</button>
                </div>
                <ul className="recent__list">
                  {recents.map((term) => (
                    <li key={term} className="recent__chip">
                      <button type="button" className="recent__term" onClick={() => runNow(term)}>
                        <MdHistory aria-hidden="true" />
                        {term}
                      </button>
                      <button type="button" className="recent__remove" aria-label={`Remove ${term} from recent searches`} onClick={() => useRecentSearches.getState().remove(term)}>
                        <MdClose aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <p className="c-text-2 t-body-md page__pad">Search for movies and TV shows across your installed addons.</p>
          </>
        ) : null}
        {state.kind === "searching" ? (
          <div className="search__status page__pad">
            <Spinner small /> <span className="c-text-2 t-body-md">Searching…</span>
          </div>
        ) : null}
        {state.kind === "results" && hasResults ? (
          <div onClickCapture={() => useRecentSearches.getState().add(query)}>
            {sections ? (
              <>
                {serviceNote}
                {sections.map((s) => <ResultGrid key={s.title} title={s.title} items={s.items} watched={watched} />)}
                {serviceEnd}
              </>
            ) : null}
            {!sections && shown.anime.length ? <ResultGrid title="Anime" items={shown.anime} watched={watched} /> : null}
            {noAnime}
            {!sections && shown.movies.length ? <ResultGrid title="Movies" items={shown.movies} watched={watched} /> : null}
            {!sections && shown.tvShows.length ? <ResultGrid title="TV Shows" items={shown.tvShows} watched={watched} /> : null}
            {state.loading ? (
              <div className="search__status page__pad">
                <Spinner small /> <span className="c-text-2 t-body-sm">Still checking other addons…</span>
              </div>
            ) : null}
          </div>
        ) : null}
        {none ? noResults : null}
        {state.kind === "error" ? <p className="c-coral t-body-md page__pad" role="alert">{state.message}</p> : null}
      </div>
    </div>
  );
}

/** A titled, wrapping poster grid: no sideways scrolling to see every match. */
function ResultGrid({ title, items, watched }: { title: string; items: Content[]; watched: ReturnType<typeof useWatchedIds> }) {
  const marked = sectionWithWatched({ id: `search_${title}`, title, items, style: "STANDARD" }, watched).items;
  return (
    <section aria-label={title}>
      <h2 className="t-title-lg search__heading">
        {title} <span className="c-text-3 t-body-md">{pluralize(items.length, "result")}</span>
      </h2>
      <div className="grid" role="list">
        {marked.map((content) => (
          <div role="listitem" key={content.id} style={{ display: "contents" }}>
            <ContentCard content={content} />
          </div>
        ))}
      </div>
    </section>
  );
}
