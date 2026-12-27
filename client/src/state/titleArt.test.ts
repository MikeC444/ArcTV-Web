import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogProvider } from "../domain/provider";
import { useProviders } from "../domain/registry";
import type { Content } from "../domain/types";
import { fetchTitleArt, resetTitleArt } from "./titleArt";

const title = (name: string, type: Content["type"], poster: string | null = `${name}.jpg`) => ({ id: name, title: name, type, posterUrl: poster, backdropUrl: null }) as Content;
const addon = (id: string, search: CatalogProvider["search"]) => ({ id, name: id, search }) as CatalogProvider;
const install = (...providers: CatalogProvider[]) => useProviders.setState({ providers });

beforeEach(resetTitleArt);

describe("a title's pictures, by its name", () => {
  it("takes only the title of exactly that name and kind", async () => {
    install(addon("cinemeta", async () => [title("Dune: Part Two", "MOVIE"), title("Dune", "TV_SHOW", "show.jpg"), title("Dune", "MOVIE", "film.jpg")]));
    expect((await fetchTitleArt("Dune", "MOVIE"))?.poster).toBe("film.jpg");
    expect((await fetchTitleArt("dune part two", "MOVIE"))?.poster).toBe("Dune: Part Two.jpg");
    expect(await fetchTitleArt("Dune Messiah", "MOVIE")).toBeNull();
  });
  it("asks Cinemeta first, and the next addon when it does not know the title", async () => {
    const other = vi.fn(async () => [title("Rare", "MOVIE", "other.jpg"), title("Known", "MOVIE", "other.jpg")]);
    install(addon("other", other), addon("com.linvo.cinemeta", async () => [title("Known", "MOVIE", "cinemeta.jpg")]));
    expect((await fetchTitleArt("Known", "MOVIE"))?.poster).toBe("cinemeta.jpg");
    expect(other).not.toHaveBeenCalled();
    expect((await fetchTitleArt("Rare", "MOVIE"))?.poster).toBe("other.jpg");
  });
  it("asks once per title, but again after an addon did not answer", async () => {
    const search = vi.fn<CatalogProvider["search"]>().mockRejectedValueOnce(new Error("down")).mockResolvedValue([title("Up", "MOVIE")]);
    install(addon("cinemeta", search));
    expect(await fetchTitleArt("Up", "MOVIE")).toBeNull();
    const [a, b] = await Promise.all([fetchTitleArt("Up", "MOVIE"), fetchTitleArt("Up", "MOVIE")]);
    expect(a).toEqual(b);
    expect(a?.poster).toBe("Up.jpg");
    await fetchTitleArt("Up", "MOVIE");
    expect(search).toHaveBeenCalledTimes(2);
  });
});
