/**
 * The titles and new episodes behind the signature row of a streaming service's page (see serviceGroups.ts). Titles come from TMDB with the server's
 * own key; air times from TVmaze, which needs none. Only names from our own lists reach either of them, so there is nothing for a visitor to steer.
 */
import { createMemory, createQueue } from "./lookups.js";
import { EPISODES, GROUPED, type Filters, type Group, type GroupedService } from "./serviceGroups.js";
import { createTmdb, IMDB_ID, type TitleType } from "./tmdb.js";
import { isCalled, plain, type createWhereToWatch } from "./whereToWatch.js";

export interface GroupTitle {
  imdbId: string;
  type: TitleType;
  title: string;
  year: number | null;
  rating: number | null;
  overview: string;
  poster: string | null;
  backdrop: string | null;
  genres: string[];
  seasons?: number;
}
export interface TitlesPage {
  available: boolean;
  items: GroupTitle[];
  page: number;
  totalPages: number;
}
export interface Episode {
  imdbId: string;
  show: string;
  year: number | null;
  overview: string;
  poster: string | null;
  genres: string[];
  season: number;
  number: number | null;
  /** When it can be watched, in UTC. */
  airs: string;
  /** How well known the show is, 0 to 100. */
  weight: number;
}

/** What TMDB sends for a title in a list. */
export interface Listed {
  id: number;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  vote_count?: number;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  genre_ids?: number[];
}
interface ListedPage {
  results?: Listed[];
  total_pages?: number;
  total_results?: number;
}

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const TMDB_AT_ONCE = 10;
/** With fewer titles than this, a country's list is not worth showing. */
const ENOUGH = 8;
const MAX_PAGES = 25;
const ROW = 10;
const TVMAZE = "https://api.tvmaze.com/schedule";

/** TMDB's genres by the names the addons (and so the blocked-genres setting) use. */
const GENRES: Record<number, string[]> = {
  12: ["Adventure"], 14: ["Fantasy"], 16: ["Animation"], 18: ["Drama"], 27: ["Horror"], 28: ["Action"], 35: ["Comedy"], 36: ["History"], 37: ["Western"], 53: ["Thriller"],
  80: ["Crime"], 99: ["Documentary"], 878: ["Sci-Fi"], 9648: ["Mystery"], 10402: ["Music"], 10749: ["Romance"], 10751: ["Family"], 10752: ["War"],
  10759: ["Action", "Adventure"], 10762: ["Kids", "Family"], 10763: ["News"], 10764: ["Reality-TV"], 10765: ["Sci-Fi", "Fantasy"], 10766: ["Drama"], 10767: ["Talk-Show"], 10768: ["War"],
};

export const image = (path: string | null | undefined, size: string): string | null => (path && /^\/[\w.-]+$/.test(path) ? `https://image.tmdb.org/t/p/${size}${path}` : null);
const yearOf = (date: string | null | undefined): number | null => Number(date?.slice(0, 4)) || null;

export function toTitle(listed: Listed, imdbId: string, type: TitleType): GroupTitle {
  return {
    imdbId,
    type,
    title: listed.title ?? listed.name ?? "",
    year: yearOf(listed.release_date ?? listed.first_air_date),
    rating: listed.vote_count ? Math.round((listed.vote_average ?? 0) * 10) / 10 : null,
    overview: listed.overview ?? "",
    poster: image(listed.poster_path, "w500"),
    backdrop: image(listed.backdrop_path, "w1280"),
    genres: [...new Set((listed.genre_ids ?? []).flatMap((id) => GENRES[id] ?? []))],
  };
}

const text = (html: string | null | undefined): string => (html ?? "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').trim();

interface Aired {
  airstamp?: string;
  season?: number;
  number?: number | null;
  show?: Show;
  _embedded?: { show?: Show };
}
interface Show {
  name?: string;
  type?: string;
  premiered?: string | null;
  summary?: string | null;
  weight?: number;
  genres?: string[];
  externals?: { imdb?: string | null };
  image?: { original?: string | null } | null;
  webChannel?: { name?: string } | null;
}

export function createServiceRows(key: string | undefined, whereToWatch: Pick<ReturnType<typeof createWhereToWatch>, "check">, fetchImpl: typeof fetch = fetch) {
  const tmdb = createTmdb(key, fetchImpl);
  const inTurn = createQueue(TMDB_AT_ONCE);
  const answers = createMemory<unknown>(12 * HOUR, 2000);
  const ids = createMemory<string | null>(7 * DAY, 10_000);
  const ask = <T>(path: string): Promise<T> => answers(path, () => inTurn(() => tmdb.get(path))) as Promise<T>;

  const folder = (type: TitleType) => (type === "MOVIE" ? "movie" : "tv");
  const imdbOf = (listed: Listed, type: TitleType): Promise<string | null> =>
    ids(`${type}:${listed.id}`, async () => {
      const found = (await inTurn(() => tmdb.get(`/${folder(type)}/${listed.id}/external_ids`))) as { imdb_id?: string | null };
      return found.imdb_id && IMDB_ID.test(found.imdb_id) ? found.imdb_id : null;
    });

  /** TMDB's numbers for a service in a country (it often has several: with adverts, sold through Amazon…), joined by |. */
  async function providerIds(service: GroupedService, type: TitleType, region: string): Promise<string> {
    const list = await ask<{ results?: Array<{ provider_id: number; provider_name?: string }> }>(`/watch/providers/${folder(type)}?watch_region=${region}`);
    return (list.results ?? []).filter((p) => isCalled(plain(p.provider_name ?? ""), service.names)).map((p) => p.provider_id).join("|");
  }

  /**
   * One page of the titles that pass the filters and are on the service: in the viewer's country, else (hardly any there) in the service's home country,
   * else all of them. Which it is goes by the first page, so that later pages carry on with the same list.
   */
  async function discover(service: GroupedService, type: TitleType, filters: Filters, page: number, region: string): Promise<ListedPage> {
    const path = (at: number, only: Filters) => `/discover/${folder(type)}?${new URLSearchParams({ sort_by: "popularity.desc", "vote_count.gte": "20", include_adult: "false", ...filters, ...only, page: String(at) })}`;
    for (const country of new Set([region, service.home])) {
      const providers = await providerIds(service, type, country);
      if (!providers) continue;
      const only = { with_watch_providers: providers, watch_region: country, with_watch_monetization_types: "flatrate|free|ads" }; // not to rent or buy
      const first = await ask<ListedPage>(path(1, only));
      if ((first.total_results ?? 0) >= ENOUGH) return page === 1 ? first : ask(path(page, only));
    }
    return ask(path(page, {}));
  }

  async function chosen(list: string[], type: TitleType): Promise<GroupTitle[]> {
    const found = await Promise.allSettled(
      list.map(async (imdbId) => {
        const answer = await ask<{ movie_results?: Listed[]; tv_results?: Listed[] }>(`/find/${imdbId}?external_source=imdb_id`);
        const listed = (type === "MOVIE" ? answer.movie_results : answer.tv_results)?.[0];
        return listed ? [toTitle(listed, imdbId, type)] : [];
      }),
    );
    return found.flatMap((one) => (one.status === "fulfilled" ? one.value : []));
  }

  /** The most watched series that have run for long. */
  async function longRunning(service: GroupedService, group: Group, region: string): Promise<GroupTitle[]> {
    const filters = { ...(group.TV_SHOW as Filters), sort_by: "vote_count.desc" };
    const pages = await Promise.all([1, 2].map((page) => discover(service, "TV_SHOW", filters, page, region)));
    const shows = await Promise.allSettled(
      pages.flatMap((p) => p.results ?? []).map(async (listed) => {
        const details = await ask<{ number_of_seasons?: number }>(`/tv/${listed.id}`);
        const seasons = details.number_of_seasons ?? 0;
        const imdbId = seasons >= group.seasons! ? await imdbOf(listed, "TV_SHOW") : null;
        return imdbId ? [{ ...toTitle(listed, imdbId, "TV_SHOW"), seasons }] : [];
      }),
    );
    return shows.flatMap((one) => (one.status === "fulfilled" ? one.value : [])).slice(0, ROW);
  }

  // ── New episodes ──
  const tvmazeTurn = createQueue(4, { count: 18, ms: 10_000 }); // TVmaze allows 20 calls in 10 seconds
  const schedules = createMemory<Aired[]>(4 * HOUR, 200);
  const schedule = (query: string): Promise<Aired[]> =>
    schedules(query, () =>
      tvmazeTurn(async () => {
        const response = await fetchImpl(`${TVMAZE}${query}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
        if (!response.ok) throw new Error(`TVmaze answered ${response.status}`);
        return (await response.json()) as Aired[];
      }),
    );

  return {
    enabled: tmdb.enabled,
    has: (service: string, group: string): boolean => Object.hasOwn(GROUPED, service) && Object.hasOwn(GROUPED[service]!.groups, group),
    hasEpisodes: (service: string): boolean => Object.hasOwn(EPISODES, service),

    async titles(serviceId: string, groupId: string, type: TitleType, page: number, region: string): Promise<TitlesPage> {
      const service = GROUPED[serviceId]!;
      const group = service.groups[groupId]!;
      const filters = group[type];
      if (!filters) return { available: true, items: [], page, totalPages: 0 };
      if (Array.isArray(filters)) return { available: true, items: page === 1 ? await chosen(filters, type) : [], page, totalPages: 1 };
      if (group.seasons) return { available: true, items: page === 1 ? await longRunning(service, group, region) : [], page, totalPages: 1 };
      const listed = await discover(service, type, filters, page, region);
      const items = await Promise.allSettled(
        (listed.results ?? []).map(async (one) => {
          const imdbId = await imdbOf(one, type);
          return imdbId ? [toTitle(one, imdbId, type)] : [];
        }),
      );
      return { available: true, items: items.flatMap((one) => (one.status === "fulfilled" ? one.value : [])), page, totalPages: Math.min(listed.total_pages ?? 1, MAX_PAGES) };
    },

    /** Every episode that comes to the service in the seven days from `from` (a day either side is included, as days start at different times around the world). */
    async episodes(serviceId: string, from: string, region: string): Promise<Episode[]> {
      const service = EPISODES[serviceId]!;
      const days = Array.from({ length: 9 }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + (i - 1) * DAY).toISOString().slice(0, 10));
      const asked = await Promise.allSettled(days.flatMap((day) => [schedule(`?country=${service.country}&date=${day}`), schedule(`/web?date=${day}`)]));
      if (asked.every((one) => one.status === "rejected")) throw new Error("TVmaze did not answer");
      const seen = new Set<string>();
      const all = asked.flatMap((one) => (one.status === "fulfilled" ? one.value : [])).flatMap((aired) => {
        const show = aired.show ?? aired._embedded?.show;
        const imdbId = show?.externals?.imdb;
        const at = Date.parse(aired.airstamp ?? "");
        if (!show || !imdbId || !IMDB_ID.test(imdbId) || !Number.isFinite(at) || typeof aired.season !== "number" || !service.types.includes(show.type ?? "")) return [];
        const own = show.webChannel?.name === service.channel;
        if (!own && show.webChannel) return []; // on another streaming service
        const id = `${imdbId}:${aired.season}:${aired.number}`;
        if (seen.has(id)) return [];
        seen.add(id);
        const episode: Episode = {
          imdbId,
          show: show.name ?? "",
          year: yearOf(show.premiered),
          overview: text(show.summary),
          poster: show.image?.original?.startsWith("https://static.tvmaze.com/") ? show.image.original : null,
          genres: (show.genres ?? []).map((g) => (g === "Science-Fiction" ? "Sci-Fi" : g)),
          season: aired.season,
          number: aired.number ?? null,
          airs: new Date(at + (own ? 0 : service.delay * HOUR)).toISOString(),
          weight: show.weight ?? 0,
        };
        return [{ own, episode }];
      });
      const shows = [...new Set(all.filter((e) => !e.own).map((e) => e.episode.imdbId))].map((id) => ({ id, type: "TV_SHOW" as const }));
      const here = async (country: string) => {
        const where = await whereToWatch.check(shows, service.names, country);
        return new Set(Object.keys(where).filter((id) => where[id] === "here"));
      };
      let on = await here(region);
      if (on.size < ENOUGH && region !== service.home) on = await here(service.home);
      return all.filter((e) => e.own || on.has(e.episode.imdbId)).map((e) => e.episode).sort((a, b) => a.airs.localeCompare(b.airs));
    },
  };
}
