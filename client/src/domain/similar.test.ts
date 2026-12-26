import { describe, expect, it } from "vitest";
import { closestByGenre } from "./similar";
import type { Content } from "./types";

const title = (id: string, genres: string[], extra: Partial<Content> = {}): Content => ({ id, type: "MOVIE", title: id, description: "", posterUrl: null, backdropUrl: null, year: 2020, genres: genres.map((g) => ({ id: g, name: g })), cast: [], seasons: [], watched: false, providerId: "a", ...extra });

describe("closestByGenre", () => {
  const heat = title("heat", ["crime", "drama", "thriller"]);
  it("puts the most shared genres first, then the best rated, and wants two in common", () => {
    const pool = [heat, title("pride", ["drama", "romance"]), title("low", ["crime", "drama", "thriller"], { rating: 5 }), title("high", ["crime", "drama", "thriller"], { rating: 8 }), title("loose", ["crime", "drama", "action", "comedy"])];
    expect(closestByGenre(heat, pool).map((c) => c.id)).toEqual(["high", "low", "loose"]);
  });
  it("keeps films with films, takes one genre when the title has only one, and none when it has none", () => {
    expect(closestByGenre(heat, [title("show", ["crime", "drama"], { type: "TV_SHOW" })])).toEqual([]);
    expect(closestByGenre(title("a", ["horror"]), [title("b", ["horror", "comedy"])]).map((c) => c.id)).toEqual(["b"]);
    expect(closestByGenre(title("a", []), [title("b", ["horror"])])).toEqual([]);
  });
});
