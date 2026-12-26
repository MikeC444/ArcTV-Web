/**
 * "More like this" on a title's page: what TMDB recommends to people who liked it (from what they went on to like), completed with what TMDB finds
 * alike, the closest first. How close is worked out here from its place in the recommendations and the genres and keywords ("heist", "time travel")
 * the two have in common. The same kind only: films with a film, series with a series.
 */
import { createMemory, createQueue } from "./lookups.js";
import { image, toTitle, type GroupTitle, type Listed } from "./serviceRows.js";
import { createTmdb, IMDB_ID, type TitleType } from "./tmdb.js";

interface Keywords {
  keywords?: Array<{ id: number }>;
  results?: Array<{ id: number }>;
}
interface Details extends Listed {
  genres?: Array<{ id: number }>;
  keywords?: Keywords;
  recommendations?: { results?: Listed[] };
  similar?: { results?: Listed[] };
  external_ids?: { imdb_id?: string | null };
  images?: { backdrops?: Array<{ file_path: string; iso_639_1: string | null }> };
}

const HOUR = 60 * 60_000;
const AT_ONCE = 12;
/** More than the page shows, as the browser takes out blocked genres. */
const MOST = 24;
/** Titles that are only alike (not recommended) are often obscure: fewer votes than this and they stay out. */
const KNOWN = 100;
/** And they must have this share of their genres in common. */
const ALIKE = 0.4;

const genresOf = (d: Details): number[] => d.genres?.map((g) => g.id) ?? d.genre_ids ?? [];
const keywordsOf = (d: Details): number[] => (d.keywords?.keywords ?? d.keywords?.results ?? []).map((k) => k.id);
const common = (a: number[], b: number[]): number => a.filter((x) => b.includes(x)).length;
/** The share of the genres of either that both have. */
const overlap = (a: number[], b: number[]): number => {
  const both = common(a, b);
  return both ? both / (a.length + b.length - both) : 0;
};

export function createSimilar(key: string | undefined, fetchImpl: typeof fetch = fetch) {
  const tmdb = createTmdb(key, fetchImpl);
  const inTurn = createQueue(AT_ONCE);
  const answers = createMemory<GroupTitle[]>(24 * HOUR, 2000);
  const found = createMemory<Details>(7 * 24 * HOUR, 5000);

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
    const candidates = [...new Map([...alike, ...recommended].map((c) => [c.id, c])).values()].filter((c) => {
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
        const score = (place < 0 ? 0 : 0.9 - 0.025 * place) + 0.6 * sameGenres + (shared ? Math.min(0.6, (1.5 * shared) / Math.sqrt(keywords.length * theirs.length)) : 0);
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
