/**
 * "More like this" on a title's page. The candidates are what TMDB recommends to people who liked it, what TMDB finds alike, and the best-known titles about
 * the same things (its keywords: "heist", "time travel"). The closest come first, which is worked out here: the genres and keywords the two have in common,
 * the place in the recommendations, how well known it is, and whether it is of the same series of films. The same kind only: films with a film, series with a series.
 */
import { createMemory, createQueue } from "./lookups.js";
import { image, toTitle, type GroupTitle, type Listed } from "./serviceRows.js";
import { createTmdb, IMDB_ID, type TitleType } from "./tmdb.js";

interface Keywords {
  keywords?: Array<{ id: number; name?: string }>;
  results?: Array<{ id: number; name?: string }>;
}
interface Details extends Listed {
  genres?: Array<{ id: number }>;
  keywords?: Keywords;
  belongs_to_collection?: { id: number } | null;
  recommendations?: { results?: Listed[] };
  similar?: { results?: Listed[] };
  external_ids?: { imdb_id?: string | null };
  images?: { backdrops?: Array<{ file_path: string; iso_639_1: string | null }> };
}

const HOUR = 60 * 60_000;
const AT_ONCE = 12;
/** TMDB allows about 50 calls a second. */
const BURST = { count: 40, ms: 1000 };
/** More than the page shows, as the browser takes out blocked genres. */
const MOST = 24;
/** Titles that are only alike (not recommended) are often obscure: fewer votes than this and they stay out. */
const KNOWN = 100;
/** And they must have this share of their genres in common. */
const ALIKE = 0.4;
/** How many of its keywords are asked for, and how many of the titles found that way are looked at. */
const THEMES = 10;
const THEMED = 30;
/** Keywords that say nothing about what a title is like. */
const EMPTY_WORDS = new Set(["aftercreditsstinger", "duringcreditsstinger", "based on novel or book", "based on comic", "based on true story", "based on play or musical", "sequel", "prequel", "remake", "woman director", "miniseries", "independent film", "short film", "3d", "imax"]);

const genresOf = (d: Details): number[] => d.genres?.map((g) => g.id) ?? d.genre_ids ?? [];
const keywordsOf = (d: Details): number[] => (d.keywords?.keywords ?? d.keywords?.results ?? []).filter((k) => !EMPTY_WORDS.has(k.name ?? "")).map((k) => k.id);
/** 0 for a title with 100 votes or fewer, 1 from 10,000. */
const fame = (d: Listed): number => Math.min(1, Math.max(0, (Math.log10(Math.max(1, d.vote_count ?? 0)) - 2) / 2));
const common = (a: number[], b: number[]): number => a.filter((x) => b.includes(x)).length;
/** The share of the genres of either that both have. */
const overlap = (a: number[], b: number[]): number => {
  const both = common(a, b);
  return both ? both / (a.length + b.length - both) : 0;
};

export function createSimilar(key: string | undefined, fetchImpl: typeof fetch = fetch) {
  const tmdb = createTmdb(key, fetchImpl);
  const inTurn = createQueue(AT_ONCE, BURST);
  const answers = createMemory<GroupTitle[]>(24 * HOUR, 2000);
  const found = createMemory<Details>(7 * 24 * HOUR, 5000);

  const about = createMemory<Listed[]>(7 * 24 * HOUR, 2000);

  /** The best-known titles that have any of these keywords, those that have the most of them first. */
  async function themed(folder: string, keywords: number[]): Promise<Listed[]> {
    const lists = await Promise.allSettled(
      keywords.slice(0, THEMES).map((id) =>
        about(`${folder}:${id}`, async () => {
          const query = new URLSearchParams({ with_keywords: String(id), sort_by: "vote_count.desc", "vote_count.gte": String(KNOWN), include_adult: "false" });
          return ((await inTurn(() => tmdb.get(`/discover/${folder}?${query}`))) as { results?: Listed[] }).results ?? [];
        }),
      ),
    );
    const times = new Map<number, { listed: Listed; count: number }>();
    for (const listed of lists.flatMap((l) => (l.status === "fulfilled" ? l.value : []))) times.set(listed.id, { listed, count: (times.get(listed.id)?.count ?? 0) + 1 });
    return [...times.values()].sort((a, b) => b.count - a.count || (b.listed.vote_count ?? 0) - (a.listed.vote_count ?? 0)).map((t) => t.listed);
  }

  async function closest(imdbId: string, asked: TitleType): Promise<GroupTitle[]> {
    const title = await inTurn(() => tmdb.find(imdbId, asked));
    if (!title) return [];
    const folder = title.type === "MOVIE" ? "movie" : "tv";
    const self = (await inTurn(() => tmdb.get(`/${folder}/${title.id}?append_to_response=recommendations,similar,keywords`))) as Details;
    const genres = genresOf(self);
    const keywords = keywordsOf(self);
    const today = new Date().toISOString().slice(0, 10);

    const recommended = self.recommendations?.results ?? [];
    const alike = (self.similar?.results ?? []).filter((c) => (c.vote_count ?? 0) >= KNOWN && overlap(genres, genresOf(c)) >= ALIKE);
    const sameThemes = (await themed(folder, keywords)).filter((c) => !genres.length || overlap(genres, genresOf(c)) > 0).slice(0, THEMED);
    const candidates = [...new Map([...sameThemes, ...alike, ...recommended].map((c) => [c.id, c])).values()].filter((c) => {
      const out = c.release_date ?? c.first_air_date;
      return c.id !== title.id && !!out && out <= today; // nothing that cannot be watched yet
    });
    const judged = await Promise.allSettled(
      candidates.map(async (c) => {
        const details = await found(`${folder}:${c.id}`, async () => (await inTurn(() => tmdb.get(`/${folder}/${c.id}?append_to_response=external_ids,keywords,images&include_image_language=null`))) as Details);
        const id = details.external_ids?.imdb_id;
        if (!id || !IMDB_ID.test(id) || id === imdbId) return [];
        const theirs = keywordsOf(details);
        const sameGenres = overlap(genres, genresOf(details));
        const shared = common(keywords, theirs);
        if (genres.length && !sameGenres && !shared) return []; // recommended because it is popular, not because it is alike
        const place = recommended.findIndex((r) => r.id === c.id);
        const series = self.belongs_to_collection && self.belongs_to_collection.id === details.belongs_to_collection?.id;
        const score =
          (place < 0 ? 0 : 0.5 - 0.015 * place) +
          0.6 * sameGenres +
          (shared ? Math.min(0.8, (1.6 * shared) / Math.sqrt(keywords.length * theirs.length)) : 0) +
          0.5 * fame(c) +
          (series ? 0.5 : 0);
        // a picture without the title in it, as its logo is drawn over it
        const clean = details.images?.backdrops?.filter((b) => b.iso_639_1 === null).map((b) => b.file_path) ?? [];
        const picture = clean.includes(c.backdrop_path ?? "") ? c.backdrop_path : (clean[0] ?? c.backdrop_path);
        return [{ score, item: { ...toTitle({ ...c, genre_ids: genresOf(details) }, id, title.type), backdrop: image(picture, "w1280") } }];
      }),
    );
    return judged
      .flatMap((one) => (one.status === "fulfilled" ? one.value : []))
      .sort((a, b) => b.score - a.score)
      .slice(0, MOST)
      .map((one) => one.item);
  }

  return {
    enabled: tmdb.enabled,
    to: (imdbId: string, type: TitleType): Promise<GroupTitle[]> => answers(`${type}:${imdbId}`, () => closest(imdbId, type)),
  };
}
