import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createWhereToWatch } from "../src/whereToWatch.js";
import { appWith } from "./helpers/app.js";
import { createMockBackend } from "./helpers/mockBackend.js";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const provider = (...names: string[]) => names.map((provider_name) => ({ provider_name }));
const KEY = "0123456789abcdef0123456789abcdef";

/** tt1 streams on Netflix in the US and GB, tt2 can be bought from "Netflix Shop" and streams on Paramount+ sold through Apple TV, tt3 fails. */
const fakeTmdb = () =>
  vi.fn(async (input: string | URL) => {
    const { pathname } = new URL(String(input));
    if (pathname === "/3/find/tt1") return json({ movie_results: [], tv_results: [{ id: 1 }] });
    if (pathname === "/3/find/tt2") return json({ movie_results: [{ id: 2 }], tv_results: [] });
    if (pathname === "/3/tv/1/watch/providers") return json({ results: { US: { flatrate: provider("Netflix basic with Ads") }, GB: { flatrate: provider("Netflix") }, AU: { flatrate: provider("Stan") } } });
    if (pathname === "/3/movie/2/watch/providers") return json({ results: { US: { buy: provider("Netflix Shop"), flatrate: provider("Paramount+ Apple TV Channel") } } });
    return json({}, 500);
  }) as unknown as typeof fetch;
const titles = [{ id: "tt1", type: "TV_SHOW" as const }, { id: "tt2", type: "MOVIE" as const }, { id: "tt3", type: "MOVIE" as const }];

describe("where to watch", () => {
  it("says for each title whether it streams on the service here, elsewhere or not; one that failed is left out", async () => {
    const where = createWhereToWatch(KEY, fakeTmdb());
    expect(await where.check(titles, ["netflix"], "US")).toEqual({ tt1: "here", tt2: "no" });
    expect(await where.check(titles, ["netflix"], "AU")).toEqual({ tt1: "elsewhere", tt2: "no" });
    expect(await where.check(titles, ["paramount plus"], "US")).toEqual({ tt1: "no", tt2: "here" });
    expect(await where.check(titles, ["apple tv"], "US")).toEqual({ tt1: "no", tt2: "no" }); // sold through Apple's app, not Apple's own
  });

  it("remembers what it was told, and looks up only a few titles at a time", async () => {
    let now = 0;
    let most = 0;
    const slow = vi.fn(async () => {
      most = Math.max(most, ++now);
      await new Promise((resolve) => setTimeout(resolve, 2));
      now--;
      return json({ movie_results: [], tv_results: [] });
    });
    const where = createWhereToWatch(KEY, slow);
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `tt${i}`, type: "MOVIE" as const }));
    await where.check(many, ["netflix"], "US");
    await where.check(many, ["hulu"], "GB");
    expect(slow).toHaveBeenCalledTimes(30);
    expect(most).toBeLessThanOrEqual(8);
  });
});

describe("GET /api/where-to-watch", () => {
  const ok = { region: "US", names: "netflix", titles: "TV_SHOW:tt1" };
  it("says it cannot tell without a TMDB key", async () => {
    const res = await request(appWith(createMockBackend().fetch)).get("/api/where-to-watch").query(ok);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ available: false, titles: {} });
  });
  it("turns away anything that is not a country, a name and IMDb ids", async () => {
    const app = appWith(createMockBackend().fetch, { tmdbKey: KEY });
    for (const bad of [{ region: "usa" }, { names: "net/../flix" }, { titles: "TV_SHOW:../../x" }, { titles: "" }]) {
      expect((await request(app).get("/api/where-to-watch").query({ ...ok, ...bad })).status, JSON.stringify(bad)).toBe(400);
    }
  });
});
