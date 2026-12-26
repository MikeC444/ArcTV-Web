import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createSimilar } from "../src/similar.js";
import { appWith } from "./helpers/app.js";
import { createMockBackend } from "./helpers/mockBackend.js";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const KEY = "0123456789abcdef0123456789abcdef";
const listed = (id: number, genre_ids: number[], more = {}) => ({ id, title: `Film ${id}`, release_date: "2001-05-05", vote_average: 7, vote_count: 500, backdrop_path: `/own${id}.jpg`, poster_path: "/p.jpg", genre_ids, ...more });
const words = (...ids: number[]) => ({ keywords: { keywords: ids.map((id) => ({ id })) } });

/** The film tt1 (TMDB 1): crime and drama, keywords 100 to 103. */
function fakeTmdb() {
  const recommendations = [listed(10, [35]), listed(11, [18]), listed(12, [80, 18]), listed(13, [80, 18], { release_date: "2999-01-01" }), listed(14, [80])];
  const similar = [listed(20, [80, 18]), listed(21, [80, 18], { vote_count: 5 }), listed(22, [35, 18, 10749])];
  const details: Record<string, object> = {
    10: { genres: [{ id: 35 }], ...words(7) },
    11: { genres: [{ id: 18 }], ...words(8) },
    12: { genres: [{ id: 80 }, { id: 18 }], ...words(100, 101, 102), images: { backdrops: [{ file_path: "/clean.jpg", iso_639_1: null }] } },
    30: { genres: [{ id: 80 }, { id: 18 }], ...words(100, 101, 102) },
    20: { genres: [{ id: 80 }, { id: 18 }], ...words(100, 101, 102, 103), images: { backdrops: [{ file_path: "/x.jpg", iso_639_1: null }, { file_path: "/own20.jpg", iso_639_1: null }] } },
  };
  const fetchImpl = vi.fn(async (input: string | URL) => {
    const { pathname, searchParams } = new URL(String(input));
    if (pathname === "/3/discover/movie") return json({ results: searchParams.get("with_keywords") === "103" ? [] : [listed(30, [80, 18], { vote_count: 20_000 }), listed(31, [99])] });
    if (pathname.startsWith("/3/find/")) return json({ movie_results: pathname.endsWith("/tt1") ? [{ id: 1 }] : [], tv_results: [] });
    if (pathname === "/3/movie/1") return json({ id: 1, genres: [{ id: 80 }, { id: 18 }], keywords: { keywords: [100, 101, 102, 103].map((id) => ({ id })).concat({ id: 9, name: "duringcreditsstinger" } as { id: number }) }, recommendations: { results: recommendations }, similar: { results: similar } });
    const id = pathname.split("/").pop()!;
    return details[id] ? json({ ...details[id], external_ids: { imdb_id: `tt${id}` } }) : json({}, 500);
  });
  return { fetchImpl: fetchImpl as unknown as typeof fetch, asked: () => vi.mocked(fetchImpl).mock.calls.map(([u]) => new URL(String(u)).pathname.slice(2)) };
}

describe("titles like another", () => {
  it("puts the closest first, and leaves out what has nothing in common, is not out yet, is obscure or cannot be looked up", async () => {
    const tmdb = fakeTmdb();
    const list = await createSimilar(KEY, tmdb.fetchImpl).to("tt1", "MOVIE");
    expect(list.map((t) => t.imdbId)).toEqual(["tt12", "tt30", "tt20", "tt11"]); // 30 was found by its keywords
    expect(list[0]).toMatchObject({ type: "MOVIE", title: "Film 12", year: 2001, genres: ["Crime", "Drama"] });
    expect(tmdb.asked()).not.toContain("/movie/13");
    expect(tmdb.asked()).not.toContain("/movie/21");
    expect(tmdb.asked()).not.toContain("/movie/22");
    expect(tmdb.asked()).not.toContain("/movie/31");
    expect(tmdb.asked().filter((p) => p === "/discover/movie")).toHaveLength(4); // not for the keyword that says nothing
  });

  it("prefers a picture without writing: the title's own when it has none, else another", async () => {
    const list = await createSimilar(KEY, fakeTmdb().fetchImpl).to("tt1", "MOVIE");
    expect(list.map((t) => t.backdrop?.split("/").pop())).toEqual(["clean.jpg", "own30.jpg", "own20.jpg", "own11.jpg"]);
  });

  it("looks a title up once, and has nothing for one TMDB does not know", async () => {
    const tmdb = fakeTmdb();
    const similar = createSimilar(KEY, tmdb.fetchImpl);
    await Promise.all([similar.to("tt1", "MOVIE"), similar.to("tt1", "MOVIE")]);
    expect(tmdb.asked().filter((p) => p === "/movie/1")).toHaveLength(1);
    expect(await similar.to("tt999", "MOVIE")).toEqual([]);
  });
});

describe("GET /api/similar", () => {
  it("is open to visitors, checks what it is asked, and says when it is off", async () => {
    const app = appWith(createMockBackend().fetch);
    expect((await request(app).get("/api/similar?imdbId=tt1&type=MOVIE")).body).toEqual({ available: false, items: [] });
    expect((await request(app).get("/api/similar?imdbId=nm1&type=MOVIE")).status).toBe(400);
    expect((await request(app).get("/api/similar?imdbId=tt1&type=GAME")).status).toBe(400);
  });
});
