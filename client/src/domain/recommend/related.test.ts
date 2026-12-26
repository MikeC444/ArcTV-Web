import { describe, expect, it } from "vitest";
import { MAX_RESULTS, RELATED_DISLIKED, RELATED_LIKED } from "./config";
import { recommend, type Candidate, type MovieRef } from "./engine";
import type { Features } from "./features";
import { closenessOf, relatedSeeds } from "./related";
import { collectInteractions, type InteractionInput } from "./signals";

const said = (id: string, feedback: "like" | "dislike" | null = "like", extra: Partial<InteractionInput> = {}): InteractionInput => ({ id, title: id.toUpperCase(), feedback, completed: false, inWatchlist: false, ...extra });
const cartoon = ["animation", "adventure", "comedy"];
const film = (id: string, extra: Partial<Candidate> = {}): Candidate => ({ id, title: id, genres: cartoon, rating: 7, year: 2010, type: "MOVIE", ...extra });

describe("which titles are asked what is like them", () => {
  const many = collectInteractions([...Array.from({ length: 40 }, (_, i) => said(`l${i}`)), ...Array.from({ length: 9 }, (_, i) => said(`d${i}`, "dislike"))]);
  it("takes a bounded number, others with another seed, and all of them when there are few", () => {
    const one = relatedSeeds(many, 1);
    expect(one.filter((i) => i.weight > 0)).toHaveLength(RELATED_LIKED);
    expect(one.filter((i) => i.weight < 0)).toHaveLength(RELATED_DISLIKED);
    expect(relatedSeeds(many, 1)).toEqual(one);
    expect(relatedSeeds(many, 2)).not.toEqual(one);
    expect(relatedSeeds(collectInteractions([said("a"), said("b"), said("c", "dislike")]))).toHaveLength(3);
  });
});

describe("closeness to the profile's own titles", () => {
  it("counts the place in the list, being like several, how strong the signal is, and dislikes against it", () => {
    const own = collectInteractions([said("a"), said("b"), said("saved", null, { inWatchlist: true }), said("no", "dislike")]);
    const near = closenessOf(new Map([["a", ["both", "first", "last"]], ["b", ["both", "x"]], ["saved", ["mild"]], ["no", ["bad", "last"]]]), own);
    const score = (id: string) => near.get(id)!.score;
    expect(score("both")).toBeGreaterThan(score("first"));
    expect(score("first")).toBeGreaterThan(score("last"));
    expect(score("first")).toBeGreaterThan(score("mild"));
    expect(score("bad")).toBeLessThan(0);
    expect(score("last")).toBeCloseTo(0); // as close to a liked one as to a disliked one
    expect(near.get("both")!.sources.map((s) => s.id)).toEqual(["a", "b"]);
    expect(near.get("bad")!.sources).toEqual([]);
  });
});

describe("recommend() with what is like the profile's titles", () => {
  const features = new Map<string, Features>();
  const run = (own: InteractionInput[], pool: Candidate[], related?: Map<string, string[]>, types: Record<string, "MOVIE" | "TV_SHOW"> = {}) =>
    recommend({
      interactions: collectInteractions(own),
      excludeIds: new Set(own.map((o) => o.id)),
      pool,
      interactionRefs: new Map(own.map((o): [string, MovieRef] => [o.id, { id: o.id, type: types[o.id] ?? "MOVIE" }])),
      loadFeatures: async (refs) => new Map(refs.map((r) => [r.id, features.get(r.id) ?? { genres: cartoon, directors: r.id.startsWith("show") ? [] : [`director of ${r.id}`], cast: [] }])),
      related,
    });
  const ids = (r: Awaited<ReturnType<typeof run>>) => r.items.map((i) => i.id);
  const kids = [said("toys"), said("fish"), said("ice")];

  it("puts what is really like them before what only has the same genres, and says which one it is like", async () => {
    const result = await run(kids, [film("adult", { rating: 9.5 }), film("toys2"), film("cars")], new Map([["toys", ["toys2", "cars"]], ["fish", ["cars"]]]));
    expect(ids(result)).toEqual(["cars", "toys2", "adult"]);
    expect(result.items[1]!.reason).toBe("Because you liked TOYS");
  });

  it("does not put series before films because they list no director", async () => {
    const pool = [...Array.from({ length: 30 }, (_, i) => film(`show${i}`, { type: "TV_SHOW", rating: 9 })), ...Array.from({ length: 30 }, (_, i) => film(`film${i}`))];
    expect(ids(await run(kids, pool)).filter((id) => id.startsWith("show"))).toEqual([]);
    const mixed = ids(await run([...kids, said("series")], pool, undefined, { series: "TV_SHOW" }));
    expect(mixed).toHaveLength(MAX_RESULTS);
    expect(mixed.filter((id) => id.startsWith("show")).length).toBeGreaterThanOrEqual(5); // its share: a quarter
    expect(mixed.filter((id) => id.startsWith("show")).length).toBeLessThan(10);
  });

  it("leaves out what is not out yet, has no rating or a bad one, unless the addon gives no ratings", async () => {
    const pool = [film("good"), film("fine"), film("ok"), film("next year", { year: new Date().getFullYear() + 1 }), film("unrated", { rating: null }), film("bad", { rating: 4 })];
    expect(ids(await run(kids, pool)).sort()).toEqual(["fine", "good", "ok"]);
    expect(ids(await run([], pool)).sort()).toEqual(["fine", "good", "ok"]); // the popular row too
    expect(ids(await run(kids, [film("a", { rating: null }), film("b", { rating: null })])).sort()).toEqual(["a", "b"]);
  });

  it("puts the better rated of two alike first, but a good rating does not make up for being disliked", async () => {
    const result = await run([said("toys"), said("fish"), said("saw", "dislike")], [film("so-so", { rating: 6 }), film("great", { rating: 8.5 }), film("saw2", { rating: 9.9, genres: ["horror"] })], new Map([["saw", ["saw2"]]]));
    expect(ids(result).slice(0, 2)).toEqual(["great", "so-so"]);
    expect(result.items.find((i) => i.id === "saw2")?.score ?? -1).toBeLessThan(0.5);
  });
});
