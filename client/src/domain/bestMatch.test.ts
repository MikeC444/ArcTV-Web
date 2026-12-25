import { describe, expect, it } from "vitest";
import { bestMatch } from "./search";
import type { Content } from "./types";

const t = (title: string, type: Content["type"] = "MOVIE") => ({ id: title, title, type }) as Content;

describe("bestMatch (the Top result on Search)", () => {
  it("prefers the exact name, wherever it is listed and whatever its kind", () => {
    expect(bestMatch("batman", [[t("Batman Begins"), t("Batman")]])?.title).toBe("Batman");
    expect(bestMatch("Breaking bad", [[t("El Camino: A Breaking Bad Movie")], [t("Breaking Bad", "TV_SHOW")]])?.title).toBe("Breaking Bad");
  });
  it("takes the newer one when a film and a show have the same name", () => {
    expect(bestMatch("fargo", [[{ ...t("Fargo"), year: 1996 }], [{ ...t("Fargo", "TV_SHOW"), year: 2014 }]])?.type).toBe("TV_SHOW");
    expect(bestMatch("batman", [[t("Batman Begins"), { ...t("Batman"), year: 1989 }], [{ ...t("Batman", "TV_SHOW"), year: 1966 }]])?.type).toBe("MOVIE");
  });
  it("overlooks accents, punctuation, '&' and a leading article", () => {
    expect(bestMatch("amelie", [[t("Amelia"), t("Amélie")]])?.title).toBe("Amélie");
    expect(bestMatch("spider man", [[t("Spider-Verse"), t("Spider-Man")]])?.title).toBe("Spider-Man");
    expect(bestMatch("odyssey", [[t("Odyssey 5"), t("The Odyssey")]])?.title).toBe("The Odyssey");
    expect(bestMatch("fast and furious", [[t("2 Fast"), t("Fast & Furious")]])?.title).toBe("Fast & Furious");
  });
  it("otherwise a name that starts with it, then one that has it in it, then the addons' first", () => {
    expect(bestMatch("bat", [[t("Combat"), t("Batman"), t("Batwoman")]])?.title).toBe("Batman");
    expect(bestMatch("nolan", [[t("Inception"), t("Tenet")]])?.title).toBe("Inception");
    expect(bestMatch("x", [[], []])).toBeNull();
  });
});
