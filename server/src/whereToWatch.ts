/**
 * Which titles are on a streaming service, from TMDB's "watch providers" (the data is JustWatch's). For a search that names a service
 * ("stranger things netflix"): the browser sends the titles it found and the names the service goes by, and gets back, for each title,
 * whether it is on it in the viewer's country, only in others, or not at all. What a title is on is kept for a day.
 */
import { createTmdb, type TitleType } from "./tmdb.js";

export type OnService = "here" | "elsewhere" | "no";
export interface Title {
  id: string;
  type: TitleType;
}

const TTL_MS = 24 * 60 * 60_000;
const MAX_ENTRIES = 3000;
const AT_ONCE = 8;
export const MAX_TITLES = 30;

/** Names of the services a title streams on (included with a subscription, free or with adverts; not to rent or buy), by country. */
type Services = Record<string, string[]>;

const plain = (text: string): string => text.normalize("NFD").replace(/[\u0300-\u036f']/g, "").toLowerCase().replace(/\+/g, " plus ").replace(/[^a-z0-9]+/g, " ").trim();

export function createWhereToWatch(key: string | undefined, fetchImpl: typeof fetch = fetch) {
  const tmdb = createTmdb(key, fetchImpl);
  const cache = new Map<string, { at: number; value: Services }>();
  const pending = new Map<string, Promise<Services>>();
  let running = 0;
  const waiting: Array<() => void> = [];

  /** However many people search at once, only a few titles are looked up at a time, to stay inside TMDB's limit. */
  async function inTurn<T>(job: () => Promise<T>): Promise<T> {
    if (running >= AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
    else running++;
    try {
      return await job();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  }

  async function lookup({ id, type }: Title): Promise<Services> {
    const found = await tmdb.find(id, type);
    if (!found) return {};
    const answer = (await tmdb.get(`/${found.type === "MOVIE" ? "movie" : "tv"}/${found.id}/watch/providers`)) as {
      results?: Record<string, Partial<Record<"flatrate" | "free" | "ads", Array<{ provider_name?: string }>>>>;
    };
    return Object.fromEntries(
      Object.entries(answer.results ?? {}).map(([country, ways]) => [country, [...new Set([...(ways.flatrate ?? []), ...(ways.free ?? []), ...(ways.ads ?? [])].map((p) => plain(p.provider_name ?? "")))]]),
    );
  }

  function services(title: Title): Promise<Services> {
    const cacheKey = `${title.type}:${title.id}`;
    const hit = cache.get(cacheKey);
    if (hit && Date.now() - hit.at < TTL_MS) return Promise.resolve(hit.value);
    let run = pending.get(cacheKey);
    if (!run) {
      run = inTurn(() => lookup(title))
        .then((value) => {
          if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
          cache.set(cacheKey, { at: Date.now(), value });
          return value;
        })
        .finally(() => pending.delete(cacheKey));
      pending.set(cacheKey, run);
    }
    return run;
  }

  return {
    enabled: tmdb.enabled,
    /** `names`: what the service is called; "netflix" also means "Netflix basic with Ads". A title whose lookup failed is left out of the answer. */
    async check(titles: Title[], names: string[], region: string): Promise<Record<string, OnService>> {
      const wanted = names.map(plain).filter(Boolean);
      const has = (list: string[] | undefined) => (list ?? []).some((provider) => wanted.some((name) => provider === name || provider.startsWith(`${name} `)));
      const answers = await Promise.allSettled(titles.map(services));
      return Object.fromEntries(
        answers.flatMap((answer, i) => {
          if (answer.status === "rejected") return [];
          const where: OnService = has(answer.value[region]) ? "here" : Object.values(answer.value).some(has) ? "elsewhere" : "no";
          return [[titles[i]!.id, where]];
        }),
      );
    },
  };
}
