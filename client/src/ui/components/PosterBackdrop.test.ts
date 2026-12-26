import { describe, expect, it } from "vitest";
import type { Content, HomeSection } from "../../domain/types";
import { mixTitles } from "./PosterBackdrop";

const title = (id: string, posterUrl: string | null = `https://img/${id}.jpg`): Content => ({ id, type: "MOVIE", title: id, description: "", posterUrl, backdropUrl: null, providerId: "p", genres: [], cast: [], seasons: [], watched: false }) as unknown as Content;
const row = (id: string, items: Content[]): HomeSection => ({ id, title: id, items, style: "POSTER" }) as unknown as HomeSection;

describe("the posters behind the sign-in pages", () => {
  it("takes one title from each row in turn, each once, and skips titles without a poster", () => {
    const sections = [row("a", [title("1"), title("2"), title("3")]), row("b", [title("4"), title("1"), title("5", null)])];
    expect(mixTitles(sections, 10).map((t) => t.id)).toEqual(["1", "4", "2", "3"]);
  });

  it("stops at the number asked for, and copes with nothing", () => {
    expect(mixTitles([row("a", [title("1"), title("2")]), row("b", [title("3")])], 2).map((t) => t.id)).toEqual(["1", "3"]);
    expect(mixTitles([], 5)).toEqual([]);
  });
});
