type Fetch = typeof fetch;

const TMDB = "https://api.themoviedb.org/3";
const TIMEOUT_MS = 8_000;

export const IMDB_ID = /^tt\d{1,10}$/;

export type TitleType = "MOVIE" | "TV_SHOW";

/** Asks TMDB with the server's own key, which never leaves it. Only api.themoviedb.org is ever called. */
export function createTmdb(key: string | undefined, fetchImpl: Fetch = fetch) {
  // A v4 token is a long JWT ("eyJ…"); a v3 key is 32 hex characters. Either works.
  const bearer = key?.startsWith("eyJ") === true;

  async function get(path: string): Promise<unknown> {
    const url = new URL(`${TMDB}${path}`);
    const headers: Record<string, string> = { Accept: "application/json" };
    if (bearer) headers.Authorization = `Bearer ${key}`;
    else url.searchParams.set("api_key", key!);
    const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`TMDB answered ${response.status}`);
    return response.json();
  }

  /** TMDB's own number for a title, and whether it files it under movies or series (now and then not the way the addon does). */
  async function find(imdbId: string, type: TitleType): Promise<{ id: number; type: TitleType } | null> {
    const found = (await get(`/find/${imdbId}?external_source=imdb_id`)) as { movie_results?: Array<{ id: number }>; tv_results?: Array<{ id: number }> };
    const movie = found.movie_results?.[0]?.id;
    const show = found.tv_results?.[0]?.id;
    const asked: TitleType = (type === "MOVIE" ? movie : show) !== undefined ? type : type === "MOVIE" ? "TV_SHOW" : "MOVIE";
    const id = asked === "MOVIE" ? movie : show;
    return typeof id === "number" ? { id, type: asked } : null;
  }

  return { enabled: Boolean(key), get, find };
}
