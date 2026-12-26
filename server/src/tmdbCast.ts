/**
 * Cast photos and characters from TMDB, for titles whose addon (Cinemeta) sends names only.
 *
 * The browser asks THIS server (`GET /api/cast?imdbId=tt…&type=MOVIE|TV_SHOW`); this server asks TMDB with the key from TMDB_API_KEY,
 * which never leaves it. Only api.themoviedb.org is ever called, with ids that were checked first, so there is nothing for a visitor
 * to steer (no SSRF). Answers are kept for a day, and a lookup already in flight is shared. No key → the lookup is simply off.
 */
import { createTmdb, IMDB_ID } from "./tmdb.js";

export interface CastEntry {
  name: string;
  character: string | null;
  photo: string | null;
}

type Fetch = typeof fetch;

const IMAGE = "https://image.tmdb.org/t/p/w185";
const TTL_MS = 24 * 60 * 60_000;
const MAX_ENTRIES = 1000;
const MAX_CAST = 20;

export function createTmdbCast(key: string | undefined, fetchImpl: Fetch = fetch) {
  const cache = new Map<string, { at: number; value: CastEntry[] }>();
  const pending = new Map<string, Promise<CastEntry[]>>();
  const tmdb = createTmdb(key, fetchImpl);

  async function lookup(imdbId: string, type: "MOVIE" | "TV_SHOW"): Promise<CastEntry[]> {
    const found = await tmdb.find(imdbId, type);
    if (!found) return [];
    const credits = (await tmdb.get(found.type === "MOVIE" ? `/movie/${found.id}/credits` : `/tv/${found.id}/aggregate_credits`)) as {
      cast?: Array<{ name?: string; character?: string; roles?: Array<{ character?: string }>; profile_path?: string | null; order?: number }>;
    };
    return (credits.cast ?? [])
      .filter((member) => typeof member.name === "string" && member.name.trim() !== "")
      .slice(0, MAX_CAST)
      .map((member) => ({
        name: member.name!.trim(),
        character: (member.character || member.roles?.[0]?.character || "").trim() || null,
        photo: member.profile_path && /^\/[\w.-]+$/.test(member.profile_path) ? `${IMAGE}${member.profile_path}` : null,
      }));
  }

  return {
    enabled: Boolean(key),
    async cast(imdbId: string, type: "MOVIE" | "TV_SHOW"): Promise<CastEntry[]> {
      if (!key || !IMDB_ID.test(imdbId)) return [];
      const cacheKey = `${type}:${imdbId}`;
      const hit = cache.get(cacheKey);
      if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
      let run = pending.get(cacheKey);
      if (!run) {
        run = lookup(imdbId, type).then(
          (value) => {
            if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
            cache.set(cacheKey, { at: Date.now(), value });
            pending.delete(cacheKey);
            return value;
          },
          (error) => {
            pending.delete(cacheKey);
            throw error; // not cached: the next visit tries again
          },
        );
        pending.set(cacheKey, run);
      }
      return run;
    },
  };
}
