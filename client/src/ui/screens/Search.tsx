import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";
import { MdClose, MdHistory, MdSearch, MdSearchOff } from "react-icons/md";
import { useNavigate, useSearchParams } from "react-router-dom";
import { activeProviders } from "../../domain/registry";
import { bestMatch, searchAnime, searchProviders, type AnimeSearchResults, type SearchResults } from "../../domain/search";
import type { Content } from "../../domain/types";
import { pluralize } from "../../lib/format";
import { routes } from "../../lib/routes";
import { focusElement } from "../../lib/spatialNav";
import { useWideLayout } from "../../lib/useWideLayout";
import { withoutBlocked } from "../../domain/blockedGenres";
import { useAuth } from "../../state/auth";
import { useBlockedSet } from "../../state/blockedGenres";
import { stashDetailPreview } from "../../state/pendingDetail";
import { useRecentSearches } from "../../state/recentSearches";
import { sectionWithWatched, useWatchedIds } from "../../state/hooks";
import { ContentCard } from "../components/ContentCard";
import { ResultRow, SearchIdeas, TopResult } from "../components/SearchPanels";
import { HeroSkeleton } from "../components/Skeletons";
import { EmptyState, Spinner } from "../components/States";

type SearchState =
  | { kind: "idle" }
  | { kind: "searching" }
  /** `loading` while slower addons are still answering. */
  | { kind: "results"; query: string; anime: Content[]; movies: Content[]; tvShows: Content[]; loading: boolean; animeAsked: number; animeFailed: number; animeDone: boolean }
  | { kind: "none"; query: string }
  | { kind: "error"; message: string };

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
  const navigate = useNavigate();
  const userId = useAuth((s) => s.user?.id);
  const recents = useRecentSearches((s) => s.items);
  const generation = useRef(0);
  const wide = useWideLayout();
  const [wash, setWash] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const below = useRef<HTMLDivElement>(null);

  // On a computer the page opens ready to type in (not when coming back to results, nor on touch, where it would bring up the keyboard).
  useEffect(() => {
    if (wide && !urlQuery && window.matchMedia?.("(hover: hover)").matches) input.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    useRecentSearches.getState().load();
  }, [userId]);

  const submit = useCallback(async (value: string) => {
    if (value.trim() === "") return;
    const gen = ++generation.current;
    const q = value.trim();
    const providers = activeProviders();
    if (providers.length === 0) return setState({ kind: "none", query: q });
    setState((prev) => (prev.kind === "results" ? { ...prev, loading: true } : { kind: "searching" })); // keep the old results up until the new ones arrive
    // Anime has its own line, asked only of the addons that have anime catalogues: without one there is never an anime line.
    const animeProviders = providers.filter((p) => p.hasAnimeSearch === true);
    let regular: SearchResults = { movies: [], tvShows: [], pending: providers.length, failed: 0 };
    let anime: AnimeSearchResults = { items: [], pending: animeProviders.length, failed: 0 };
    const publish = () => gen === generation.current && setState(toState(q, regular, anime, providers.length, animeProviders.length));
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
  const suggestions = useMemo(() => [...shown.anime, ...shown.movies, ...shown.tvShows].slice(0, SUGGESTION_COUNT), [shown]);
  const animeIds = useMemo(() => new Set(shown.anime.map((c) => c.id)), [shown.anime]);
  const top = useMemo(() => (wide && state.kind === "results" ? bestMatch(state.query, [shown.anime, shown.movies, shown.tvShows]) : null), [wide, state, shown]);
  // a phone lists the first matches under the field; on anything wider the results themselves are right there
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
    if (wide && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      const next = event.key === "ArrowDown" ? below.current?.querySelector<HTMLElement>(".recent__term, .hero__actions button, .card__surface") : document.querySelector<HTMLElement>('.navitem[data-selected="true"]');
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

  const hasResults = shown.anime.length > 0 || shown.movies.length > 0 || shown.tvShows.length > 0;
  // said only when an addon that has anime was asked
  const noAnime =
    state.kind === "results" && !shown.anime.length && state.animeAsked > 0 && state.animeDone ? (
      <section aria-label="Anime">
        <h2 className="t-title-lg search__heading">Anime</h2>
        <p className="c-text-2 t-body-md page__pad">
          {state.animeFailed >= state.animeAsked ? "Your anime addons didn't answer. Try again in a moment." : `No anime matched "${query.trim()}" in your anime addons.`}
        </p>
      </section>
    ) : null;
  // the kind the top result belongs to comes first
  const kinds = [{ title: "Anime", items: shown.anime }, { title: "Movies", items: shown.movies }, { title: "TV Shows", items: shown.tvShows }].sort((a, b) => Number(!!top && b.items.includes(top)) - Number(!!top && a.items.includes(top)));
  const none = state.kind === "none" || (state.kind === "results" && !hasResults);
  return (
    <div className={wide ? "home searchpage" : "page"} style={wide && wash ? ({ "--wash": wash } as CSSProperties) : undefined}>
      {wide ? <div className="home__wash" aria-hidden="true" data-on={wash ? "true" : "false"} /> : null}
      <h1 className={wide ? "sr-only" : "t-display-md page__title"}>Search</h1>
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
      <div ref={below} aria-live={wide ? undefined : "polite"}>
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
            {wide ? <SearchIdeas /> : <p className="c-text-2 t-body-md page__pad">Search for movies and TV shows across your installed addons.</p>}
          </>
        ) : null}
        {/* on a wide page the results are far too much to read out as they change: one line says what there is */}
        {wide ? (
          <p className="sr-only" role="status">
            {state.kind === "searching" ? "Searching…" : state.kind === "results" && hasResults && !state.loading ? `${pluralize(shown.anime.length + shown.movies.length + shown.tvShows.length, "result")} for ${state.query}` : ""}
          </p>
        ) : null}
        {state.kind === "searching" && wide ? <HeroSkeleton /> : null}
        {state.kind === "searching" && !wide ? (
          <div className="search__status page__pad">
            <Spinner small /> <span className="c-text-2 t-body-md">Searching…</span>
          </div>
        ) : null}
        {state.kind === "results" && hasResults && wide ? (
          <div onClickCapture={() => useRecentSearches.getState().add(query)}>
            {top ? <TopResult content={top} onColor={setWash} /> : null}
            {kinds.map(({ title, items }) => (items.length ? <ResultRow key={`${title}:${state.query}`} title={title} items={items} /> : null))}
            {noAnime}
            {state.loading ? (
              <div className="search__status page__pad">
                <Spinner small /> <span className="c-text-2 t-body-sm">Still checking other addons…</span>
              </div>
            ) : null}
          </div>
        ) : null}
        {state.kind === "results" && hasResults && !wide ? (
          <div onClickCapture={() => useRecentSearches.getState().add(query)}>
            {shown.anime.length ? <ResultGrid title="Anime" items={shown.anime} watched={watched} /> : null}
            {noAnime}
            {shown.movies.length ? <ResultGrid title="Movies" items={shown.movies} watched={watched} /> : null}
            {shown.tvShows.length ? <ResultGrid title="TV Shows" items={shown.tvShows} watched={watched} /> : null}
            {state.kind === "results" && state.loading ? (
              <div className="search__status page__pad">
                <Spinner small /> <span className="c-text-2 t-body-sm">Still checking other addons…</span>
              </div>
            ) : null}
          </div>
        ) : null}
        {none ? <EmptyState icon={<MdSearchOff size={48} />} title="No results" message={`Nothing found for "${state.kind === "none" ? state.query : query.trim()}". Try a different search.`} /> : null}
        {none && wide ? <SearchIdeas /> : null}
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
