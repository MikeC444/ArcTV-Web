import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogProvider } from "../domain/provider";
import type { Content } from "../domain/types";
import { forgetServicePreviews, previewOrder, servicePreview, type PreviewAsk } from "./servicePreview";
import { forgetWhereToWatch } from "./whereToWatch";

const details = vi.hoisted(() => ({ fetchTitleDetails: vi.fn() }));
vi.mock("./titleLogo", () => details);

const title = (n: number, more: Partial<Content> = {}): Content => ({ id: `tt${n}`, type: "MOVIE", title: `T${n}`, description: "", posterUrl: `p${n}`, backdropUrl: `https://x/b${n}.jpg`, genres: [], cast: [], seasons: [], watched: false, providerId: "a", ...more });
const ask = (items: Content[], more: Partial<PreviewAsk> = {}): PreviewAsk => ({
  providers: [{ id: "a", streamingServices: () => ["netflix"], getServiceItems: async () => items } as unknown as CatalogProvider],
  userId: "u",
  blocked: new Set(),
  watched: new Set(),
  ...more,
});
/** As if the page were loaded again. */
const restart = () => {
  forgetServicePreviews();
  forgetWhereToWatch();
};

/** jsdom loads no pictures: these load at once, except the addresses in `broken`. */
let broken: string[] = [];
class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  referrerPolicy = "";
  set src(url: string) {
    queueMicrotask(() => (broken.includes(url) ? this.onerror?.() : this.onload?.()));
  }
}

beforeEach(() => {
  localStorage.clear();
  restart();
  broken = [];
  vi.stubGlobal("Image", FakeImage);
  details.fetchTitleDetails.mockReset().mockResolvedValue(null);
});
afterEach(() => vi.unstubAllGlobals());

describe("what the featured card shows for a streaming service", () => {
  it("is the same title until the app is started again", async () => {
    const a = ask(Array.from({ length: 30 }, (_, i) => title(i)));
    const first = await servicePreview(a, "netflix");
    for (let i = 0; i < 5; i++) expect((await servicePreview(a, "netflix"))?.content.id).toBe(first?.content.id);
  });

  it("is a different title at every start, for as many starts as are remembered", async () => {
    const a = ask(Array.from({ length: 30 }, (_, i) => title(i)));
    const seen: string[] = [];
    for (let i = 0; i < 15; i++) {
      restart();
      seen.push((await servicePreview(a, "netflix"))!.content.id);
    }
    expect(new Set(seen).size).toBe(15);
  });

  it("with only a few titles goes around them, never the same one twice in a row", async () => {
    const a = ask([title(1), title(2), title(3)]);
    const seen: string[] = [];
    for (let i = 0; i < 9; i++) {
      restart();
      seen.push((await servicePreview(a, "netflix"))!.content.id);
    }
    expect(new Set(seen).size).toBe(3);
    seen.slice(1).forEach((id, i) => expect(id).not.toBe(seen[i]));
  });

  it("prefers titles with a wide picture, and takes logo, facts and picture from the title's details", async () => {
    expect(previewOrder([title(1, { backdropUrl: "p1" }), title(2)], []).map((c) => c.id)).toEqual(["tt2", "tt1"]);
    details.fetchTitleDetails.mockResolvedValue(title(1, { backdropUrl: "https://x/wide.jpg", logoUrl: "https://x/logo.png", year: 2020 }));
    const preview = await servicePreview(ask([title(1, { backdropUrl: "p1" })]), "netflix");
    expect(preview).toMatchObject({ service: "netflix", picture: "https://x/wide.jpg", content: { logoUrl: "https://x/logo.png", year: 2020 } });
  });

  it("does not look up a title the list sent whole", async () => {
    await servicePreview(ask([title(1, { logoUrl: "https://x/logo.png", genres: [{ id: "c", name: "Comedy" }] })]), "netflix");
    expect(details.fetchTitleDetails).not.toHaveBeenCalled();
  });

  it("goes on to another title when a picture does not load, and has none when nothing can be shown", async () => {
    broken = ["https://x/b1.jpg"];
    for (let i = 0; i < 6; i++) {
      restart();
      localStorage.clear();
      expect((await servicePreview(ask([title(1), title(2)]), "netflix"))?.content.id).toBe("tt2");
    }
    broken = ["https://x/b1.jpg", "https://x/b2.jpg"];
    restart();
    expect(await servicePreview(ask([title(1), title(2)]), "netflix")).toBeNull();
    broken = []; // and it is tried again the next time
    expect(await servicePreview(ask([title(1), title(2)]), "netflix")).not.toBeNull();
  });

  it("leaves out watched titles, blocked genres, and with blocked genres every title whose genres nobody knows", async () => {
    const horror = title(1, { genres: [{ id: "h", name: "Horror" }] });
    const comedy = title(2, { genres: [{ id: "c", name: "Comedy" }] });
    const items = [horror, comedy, title(3), title(4)];
    details.fetchTitleDetails.mockImplementation(async (_p: string, _t: string, id: string) => (id === "tt4" ? title(4, { genres: [{ id: "h", name: "Horror" }] }) : null));
    for (let i = 0; i < 8; i++) {
      restart();
      expect((await servicePreview(ask(items, { blocked: new Set(["horror"]) }), "netflix"))?.content.id).toBe("tt2");
      restart();
      expect((await servicePreview(ask([title(1), title(2)], { watched: new Set(["tt1"]) }), "netflix"))?.content.id).toBe("tt2");
    }
  });
});
