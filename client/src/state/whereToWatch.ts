import type { CatalogProvider } from "../domain/provider";
import { serviceNames } from "../domain/serviceQuery";
import type { Content } from "../domain/types";
import { api } from "../lib/api";
import { distinctBy, interleave } from "../lib/format";
import { fetchServiceTitles, viewerRegion } from "./streamingTitles";

/** On the service in the viewer's country, only in other countries, or not on it. */
export type OnService = "here" | "elsewhere" | "no";

/** How many titles of one search are looked up (the server takes no more at once). */
export const LOOKUP_LIMIT = 30;
const LOOKUP_TIMEOUT_MS = 6000;
const IMDB_ID = /^tt\d+$/;

const known = new Map<string, OnService>();
/** Titles being asked about now: results arrive addon by addon, each time with the earlier ones among them. Each answers whether the server knew. */
const pending = new Map<string, Promise<boolean>>();
const lists = new Map<string, Content[]>();

async function ask(titles: readonly Content[], service: string, region: string, key: (id: string) => string): Promise<boolean> {
  try {
    const query = new URLSearchParams({ region, names: serviceNames(service).join(","), titles: titles.map((t) => `${t.type}:${t.id}`).join(",") });
    const answer = await api<{ available: boolean; titles: Record<string, OnService> }>(`/where-to-watch?${query}`, { signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS) });
    for (const [id, where] of Object.entries(answer.titles)) known.set(key(id), where);
    return answer.available;
  } catch {
    return false;
  } finally {
    for (const title of titles) pending.delete(key(title.id));
  }
}

/** For tests. */
export const forgetWhereToWatch = (): void => {
  known.clear();
  pending.clear();
  lists.clear();
};

/**
 * What a streaming service has: its installed addons' lists, else (no addon has the service) the most popular titles from TMDB. TMDB's titles carry no
 * genres, so `anyGenre` must be false for someone with blocked genres: they get the addons' titles only. Never throws.
 */
export async function serviceTitles(providers: readonly CatalogProvider[], service: string, anyGenre: boolean): Promise<Content[]> {
  const key = `${providers.map((p) => p.id).join()}|${service}|${anyGenre}`;
  const hit = lists.get(key);
  if (hit) return hit;
  const own = providers.filter((p) => p.streamingServices?.().includes(service));
  let items = distinctBy(interleave(await Promise.all(own.map((p) => p.getServiceItems?.(service).catch(() => [] as Content[]) ?? []))), (c) => c.id);
  if (items.length === 0 && anyGenre && providers[0]) {
    const [movies, shows] = await Promise.all([fetchServiceTitles(service, "MOVIE", 1, providers[0].id), fetchServiceTitles(service, "TV_SHOW", 1, providers[0].id)]);
    items = distinctBy(interleave([movies.items, shows.items]), (c) => c.id);
  }
  if (items.length) lists.set(key, items);
  return items;
}

/**
 * Which of these titles are on a service. Asked of our server (TMDB's "where to watch"); where it cannot say, a title counts as on the service if the
 * installed addons list it there. Never throws.
 */
export async function onService(titles: readonly Content[], service: string, providers: readonly CatalogProvider[]): Promise<{ where: Map<string, OnService>; /** Our server knew (the data is JustWatch's, which must be named). */ looked: boolean }> {
  const region = viewerRegion();
  const key = (id: string) => `${service}|${region}|${id}`;
  const asked = titles.filter((t) => IMDB_ID.test(t.id)).slice(0, LOOKUP_LIMIT);
  const missing = asked.filter((t) => !known.has(key(t.id)) && !pending.has(key(t.id)));
  if (missing.length) {
    const run = ask(missing, service, region, key);
    for (const title of missing) if (!known.has(key(title.id))) pending.set(key(title.id), run);
  }
  const answered = (await Promise.all(new Set(asked.flatMap((t) => pending.get(key(t.id)) ?? [])))).every(Boolean);
  const result = new Map<string, OnService>();
  // a title the server could not look up (no IMDb id, or no answer) goes by the addons' list
  const listed = titles.some((t) => !known.has(key(t.id))) ? new Set((await serviceTitles(providers, service, false)).map((c) => c.id)) : null;
  for (const title of titles) result.set(title.id, known.get(key(title.id)) ?? (listed?.has(title.id) ? "here" : "no"));
  return { where: result, looked: answered && asked.length > 0 };
}
