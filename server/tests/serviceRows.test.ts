import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueue } from "../src/lookups.js";
import { EPISODES, GROUPED } from "../src/serviceGroups.js";
import { createServiceRows } from "../src/serviceRows.js";
import { appWith } from "./helpers/app.js";
import { createMockBackend } from "./helpers/mockBackend.js";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const KEY = "0123456789abcdef0123456789abcdef";
const nowhere = { check: async () => ({}) };

/** `lists`: how many titles each country's Disney+ has. Title n has the IMDb id tt<n>; title 3 has none. */
function fakeTmdb(lists: Record<string, number>) {
  const asked: URL[] = [];
  const fetchImpl = vi.fn(async (input: string | URL) => {
    const url = new URL(String(input));
    asked.push(url);
    const q = url.searchParams;
    if (url.pathname.startsWith("/3/watch/providers/"))
      return json({ results: lists[q.get("watch_region")!] === undefined ? [{ provider_id: 8, provider_name: "Netflix" }] : [{ provider_id: 337, provider_name: "Disney Plus" }, { provider_id: 9, provider_name: "Not Disney Plus" }] });
    if (url.pathname === "/3/discover/movie") {
      const total = q.get("with_watch_providers") ? lists[q.get("watch_region")!]! : 100;
      return json({ total_results: total, total_pages: 90, results: [1, 2, 3].map((id) => ({ id, title: `Film ${id}`, release_date: "2001-05-05", vote_average: 7.26, vote_count: 9, poster_path: "/p.jpg", backdrop_path: "/../x", genre_ids: [16, 878, 5] })) });
    }
    const id = /^\/3\/movie\/(\d+)\/external_ids$/.exec(url.pathname)?.[1];
    if (id) return json({ imdb_id: id === "3" ? null : `tt${id}` });
    const film = /^\/3\/find\/(tt\d+)$/.exec(url.pathname)?.[1];
    if (film) return film === "tt0080684" ? json({}, 500) : json({ movie_results: [{ id: 1, title: film, release_date: "1977-01-01" }], tv_results: [] });
    return json({}, 404);
  });
  return { asked, fetchImpl: fetchImpl as unknown as typeof fetch, discovers: () => asked.filter((u) => u.pathname.includes("discover")) };
}

describe("the titles of a service's group", () => {
  it("lists what is on the service in the viewer's country, with IMDb ids and the addons' genre names", async () => {
    const tmdb = fakeTmdb({ GB: 40, US: 90 });
    const page = await createServiceRows(KEY, nowhere, tmdb.fetchImpl).titles("disney", "pixar", "MOVIE", 1, "GB");
    expect(page.items.map((t) => t.imdbId)).toEqual(["tt1", "tt2"]);
    expect(page.items[0]).toMatchObject({ type: "MOVIE", title: "Film 1", year: 2001, rating: 7.3, poster: "https://image.tmdb.org/t/p/w500/p.jpg", backdrop: null, genres: ["Animation", "Sci-Fi"] });
    expect(page.totalPages).toBe(25);
    const q = tmdb.discovers()[0]!.searchParams;
    expect(Object.fromEntries(q)).toMatchObject({ with_companies: "3", with_watch_providers: "337", watch_region: "GB", with_watch_monetization_types: "flatrate|free|ads" });
  });

  it("goes to the service's home country where the viewer's has hardly any, and to all of them where neither has", async () => {
    const few = fakeTmdb({ NZ: 2, US: 90 });
    await createServiceRows(KEY, nowhere, few.fetchImpl).titles("disney", "pixar", "MOVIE", 2, "NZ");
    expect(few.discovers().map((u) => `${u.searchParams.get("watch_region")} ${u.searchParams.get("page")}`)).toEqual(["NZ 1", "US 1", "US 2"]);
    const none = fakeTmdb({});
    await createServiceRows(KEY, nowhere, none.fetchImpl).titles("disney", "pixar", "MOVIE", 1, "NZ");
    expect(none.discovers().map((u) => u.searchParams.has("with_watch_providers"))).toEqual([false]);
  });

  it("asks TMDB once for the same page, and keeps a list chosen by hand in its order without the titles that failed", async () => {
    const tmdb = fakeTmdb({ US: 90 });
    const rows = createServiceRows(KEY, nowhere, tmdb.fetchImpl);
    await Promise.all([rows.titles("disney", "pixar", "MOVIE", 1, "US"), rows.titles("disney", "pixar", "MOVIE", 1, "US")]);
    expect(tmdb.discovers()).toHaveLength(1);
    const films = GROUPED.disney!.groups.starwars!.MOVIE as string[];
    const page = await rows.titles("disney", "starwars", "MOVIE", 1, "US");
    expect(page.items.map((t) => t.imdbId)).toEqual(films.filter((id) => id !== "tt0080684"));
    expect((await rows.titles("disney", "starwars", "MOVIE", 2, "US")).items).toEqual([]);
    expect(await rows.titles("shudder", "zombies", "TV_SHOW", 1, "US")).toMatchObject({ available: true, items: [], totalPages: 0 }); // films only
  });

  it("only lists series of enough seasons as comfort TV", async () => {
    const fetchImpl = vi.fn(async (input: string | URL) => {
      const { pathname, searchParams } = new URL(String(input));
      if (pathname.includes("providers")) return json({ results: [{ provider_id: 386, provider_name: "Peacock Premium" }] });
      if (pathname.includes("discover")) return json({ total_results: 30, results: searchParams.get("page") === "1" ? [{ id: 1, name: "Long" }, { id: 2, name: "Short" }] : [] });
      if (pathname.endsWith("external_ids")) return json({ imdb_id: "tt1" });
      return json({ number_of_seasons: pathname.endsWith("/1") ? 9 : 2 });
    }) as unknown as typeof fetch;
    const page = await createServiceRows(KEY, nowhere, fetchImpl).titles("peacock", "comfort", "TV_SHOW", 1, "US");
    expect(page.items.map((t) => [t.title, t.seasons])).toEqual([["Long", 9]]);
  });

  it("has only IMDb ids, numbers and plain filters in its lists, each title once", () => {
    for (const [service, { groups }] of Object.entries(GROUPED))
      for (const [name, group] of Object.entries(groups))
        for (const type of ["MOVIE", "TV_SHOW"] as const) {
          const list = group[type];
          if (!Array.isArray(list)) continue;
          expect(new Set(list).size, `${service} ${name}`).toBe(list.length);
          expect(list.every((id) => /^tt\d{7,8}$/.test(id)), `${service} ${name}`).toBe(true);
        }
  });
});

describe("a service's new episodes", () => {
  const show = (imdb: string | null, extra = {}) => ({ name: `Show ${imdb}`, type: "Animation", premiered: "2024-01-01", summary: "<p>Tom &amp; <b>Jerry</b></p>", weight: 90, genres: ["Science-Fiction"], externals: { imdb }, image: { original: "https://static.tvmaze.com/a.jpg" }, webChannel: null, ...extra });
  const tvmaze = () =>
    vi.fn(async (input: string | URL) => {
      const url = new URL(String(input));
      if (url.hostname !== "api.tvmaze.com") return json({}, 404);
      if (url.searchParams.get("date") !== "2026-12-22") return json([]);
      if (url.pathname === "/schedule/web")
        return json([
          { airstamp: "2026-12-22T08:00:00+00:00", season: 1, number: 3, _embedded: { show: show("tt9", { webChannel: { name: "Crunchyroll" } }) } },
          { airstamp: "2026-12-22T08:00:00+00:00", season: 1, number: 3, _embedded: { show: show("tt8", { webChannel: { name: "Other" } }) } },
        ]);
      return json([
        { airstamp: "2026-12-22T15:00:00+09:00", season: 2, number: 12, show: show("tt1") },
        { airstamp: "2026-12-22T15:00:00+09:00", season: 2, number: 12, show: show("tt1") },
        { airstamp: "2026-12-22T15:00:00+09:00", season: 1, number: 1, show: show("tt2") },
        { airstamp: "2026-12-22T15:00:00+09:00", season: 1, number: 1, show: show(null) },
        { airstamp: "2026-12-22T15:00:00+09:00", season: 1, number: 1, show: show("tt3", { type: "News" }) },
      ]);
    }) as unknown as typeof fetch;

  it("lists each once with its time, only what is on the service, and what streams only there without asking", async () => {
    const check = vi.fn(async (): Promise<Record<string, "here" | "no">> => ({ tt1: "here", tt2: "no" }));
    const list = await createServiceRows(KEY, { check }, tvmaze()).episodes("crunchyroll", "2026-12-21", "US");
    expect(list.map((e) => [e.imdbId, e.season, e.number, e.airs])).toEqual([["tt1", 2, 12, "2026-12-22T06:00:00.000Z"], ["tt9", 1, 3, "2026-12-22T08:00:00.000Z"]]);
    expect(list[0]).toMatchObject({ show: "Show tt1", overview: "Tom & Jerry", genres: ["Sci-Fi"], year: 2024, poster: "https://static.tvmaze.com/a.jpg" });
    expect(check).toHaveBeenCalledWith([{ id: "tt1", type: "TV_SHOW" }, { id: "tt2", type: "TV_SHOW" }], EPISODES.crunchyroll!.names, "US");
  });

  it("counts television episodes on Hulu from the next morning, and fails when TVmaze does not answer", async () => {
    const check = async (): Promise<Record<string, "here">> => ({ tt1: "here" });
    const hulu = await createServiceRows(KEY, { check }, tvmaze()).episodes("hulu", "2026-12-21", "US");
    expect(hulu[0]!.airs).toBe("2026-12-22T14:00:00.000Z");
    await expect(createServiceRows(KEY, { check }, vi.fn(async () => json({}, 500)) as unknown as typeof fetch).episodes("hulu", "2026-12-21", "US")).rejects.toThrow();
  });
});

describe("a queue with a limit per stretch of time", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it("starts no more than that many, and the rest when there is room again", async () => {
    const inTurn = createQueue(10, { count: 2, ms: 1000 });
    let started = 0;
    const all = Promise.all(Array.from({ length: 5 }, () => inTurn(async () => void started++)));
    await vi.advanceTimersByTimeAsync(10);
    expect(started).toBe(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(started).toBe(4);
    await vi.advanceTimersByTimeAsync(1000);
    await all;
    expect(started).toBe(5);
  });
});

describe("GET /api/service-titles and /api/service-episodes", () => {
  const titles = { service: "disney", group: "pixar", type: "MOVIE", page: "1", region: "US" };
  const today = new Date().toISOString().slice(0, 10);
  it("say they cannot tell without a TMDB key", async () => {
    const app = appWith(createMockBackend().fetch);
    expect((await request(app).get("/api/service-titles").query(titles)).body).toEqual({ available: false, items: [], page: 1, totalPages: 0 });
    expect((await request(app).get("/api/service-episodes").query({ service: "hulu", from: today, region: "US" })).body).toEqual({ available: false, episodes: [] });
  });
  it("turn away anything that is not one of our groups, a page, a country and a day near now", async () => {
    const app = appWith(createMockBackend().fetch, { tmdbKey: KEY });
    for (const bad of [{ service: "nope" }, { group: "nope" }, { service: "constructor", group: "name" }, { group: "constructor" }, { type: "X" }, { page: "0" }, { page: "26" }, { region: "usa" }]) expect((await request(app).get("/api/service-titles").query({ ...titles, ...bad })).status, JSON.stringify(bad)).toBe(400);
    for (const bad of [{ service: "disney" }, { from: "2020-01-01" }, { from: "x" }, { region: "" }]) expect((await request(app).get("/api/service-episodes").query({ service: "hulu", from: today, region: "US", ...bad })).status, JSON.stringify(bad)).toBe(400);
  });
});
