import { beforeEach, expect, it, vi } from "vitest";
import type { CatalogProvider } from "../domain/provider";
import type { Content } from "../domain/types";
import { api } from "../lib/api";
import { forgetWhereToWatch, onService, serviceTitles } from "./whereToWatch";

vi.mock("../lib/api", () => ({ api: vi.fn(), onSessionExpired: () => () => undefined }));
const asked = vi.mocked(api);
const title = (id: string): Content => ({ id, type: "MOVIE", title: id, description: "", posterUrl: null, backdropUrl: null, year: null, runtimeMinutes: null, rating: null, genres: [], cast: [], seasons: [], watched: false, providerId: "a" });
const provider = { id: "a", streamingServices: () => ["netflix"], getServiceItems: async () => [title("tt1"), title("own")] } as unknown as CatalogProvider;

beforeEach(() => {
  forgetWhereToWatch();
  asked.mockReset();
});

it("asks our server once for each title, and goes by the addons' list for ids it cannot know", async () => {
  asked.mockResolvedValue({ available: true, titles: { tt1: "no", tt2: "here" } });
  const first = await onService([title("tt1"), title("tt2"), title("kitsu:3"), title("own")], "netflix", [provider]);
  expect([...first.where]).toEqual([["tt1", "no"], ["tt2", "here"], ["kitsu:3", "no"], ["own", "here"]]);
  expect(first.looked).toBe(true);
  expect(decodeURIComponent(asked.mock.calls[0]![0])).toMatch(/names=netflix&titles=MOVIE:tt1,MOVIE:tt2$/);
  await onService([title("tt2")], "netflix", [provider]);
  expect(asked).toHaveBeenCalledTimes(1);
  // while one question is under way, the same title is not asked about again
  const both = await Promise.all([onService([title("tt1")], "hulu", [provider]), onService([title("tt1"), title("tt2")], "hulu", [provider])]);
  expect(asked.mock.calls.slice(1).map(([url]) => decodeURIComponent(url).split("titles=")[1])).toEqual(["MOVIE:tt1", "MOVIE:tt2"]);
  expect(both[1].where.get("tt1")).toBe("no");
});

it("goes by the addons' own list when the server cannot say", async () => {
  asked.mockRejectedValue(new Error("down"));
  const { where, looked } = await onService([title("tt1"), title("tt2"), title("own")], "netflix", [provider]);
  expect([...where.values()]).toEqual(["here", "no", "here"]);
  expect(looked).toBe(false);
});

it("lists a service no addon has from TMDB, but not for someone with blocked genres", async () => {
  asked.mockResolvedValue({ available: true, page: 1, totalPages: 1, items: [{ imdbId: "tt9", type: "MOVIE", title: "Nine", year: 2020, rating: 7, overview: "", poster: null, backdrop: null }] });
  expect((await serviceTitles([provider], "hulu", true)).map((c) => c.id)).toEqual(["tt9"]);
  expect(await serviceTitles([provider], "hulu", false)).toEqual([]);
  expect((await serviceTitles([provider], "netflix", true)).map((c) => c.id)).toEqual(["tt1", "own"]);
});
