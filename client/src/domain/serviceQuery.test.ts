import { describe, expect, it } from "vitest";
import { parseServiceQuery, serviceNames } from "./serviceQuery";

const parsed = (q: string) => {
  const r = parseServiceQuery(q);
  return r && [r.service, r.rest, r.type, r.unsure];
};

describe("parseServiceQuery", () => {
  it("knows a service typed on its own, however it is written", () => {
    expect(parsed("Netflix")).toEqual(["netflix", "", null, false]);
    for (const q of ["disney+", "Disney Plus", "disneyplus", "disney +"]) expect(parsed(q), q).toEqual(["disney", "", null, false]);
    expect(parsed("amazon prime")).toEqual(["prime", "", null, false]);
    expect(parsed("hbo")).toEqual(["max", "", null, false]);
    expect(parsed("bbc iplayer")).toEqual(["iplayer", "", null, false]);
  });

  it("takes the service off either end of a title", () => {
    expect(parsed("Stranger Things netflix")).toEqual(["netflix", "Stranger Things", null, false]);
    expect(parsed("netflix stranger things")).toEqual(["netflix", "stranger things", null, false]);
    expect(parsed("dark on netflix")).toEqual(["netflix", "dark", null, false]);
    expect(parsed("Wall-E (Disney+)")).toEqual(["disney", "Wall-E", null, false]);
    expect(parsed("the boys - prime video")).toEqual(["prime", "the boys", null, false]);
  });

  it("understands movies and shows", () => {
    expect(parsed("netflix movies")).toEqual(["netflix", "", "MOVIE", false]);
    expect(parsed("tv shows on hulu")).toEqual(["hulu", "", "TV_SHOW", false]);
    expect(parsed("scary movie netflix")).toEqual(["netflix", "scary movie", null, false]);
  });

  it("is unsure about words that are often part of a title", () => {
    expect(parsed("mad max")).toEqual(["max", "mad", null, true]);
    expect(parsed("star trek discovery")).toEqual(["discovery", "star trek", null, true]);
  });

  it("leaves every other search alone", () => {
    for (const q of ["", "stranger things", "netf", "maximum", "skyfall", "the netflix story", "sky's"]) expect(parsed(q), q).toBeNull();
  });
});

it("serviceNames has the names other lists use", () => {
  expect(serviceNames("disney")).toContain("disney plus");
  expect(serviceNames("prime")).toContain("amazon prime video");
  for (const name of [...serviceNames("prime"), ...serviceNames("max")]) expect(name).toMatch(/^[a-z0-9 ]{2,30}$/);
});
