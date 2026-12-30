import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogProvider } from "../domain/provider";
import type { Content } from "../domain/types";
import { forgetServiceHands, knownHand, serviceHand, type HandAsk } from "./serviceHand";
import { forgetWhereToWatch } from "./whereToWatch";

const title = (n: number, more: Partial<Content> = {}): Content => ({ id: `tt${n}`, type: "MOVIE", title: `T${n}`, description: "", posterUrl: `p${n}`, backdropUrl: null, genres: [], cast: [], seasons: [], watched: false, providerId: "a", ...more });
const titles = (count: number) => Array.from({ length: count }, (_, i) => title(i));
let asked = 0;
const ask = (items: Content[], more: Partial<HandAsk> = {}): HandAsk => ({
  providers: [{ id: "a", streamingServices: () => ["netflix", "max"], getServiceItems: async () => (asked++, items) } as unknown as CatalogProvider],
  userId: "u",
  blocked: new Set(),
  watched: new Set(),
  width: 140,
  ...more,
});
/** As if the page were loaded again. */
const restart = () => {
  forgetServiceHands();
  forgetWhereToWatch();
};

/** jsdom loads no pictures: these load at once, except the addresses in `broken`. */
let broken: string[] = [];
class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(url: string) {
    queueMicrotask(() => (broken.includes(url) ? this.onerror?.() : this.onload?.()));
  }
}

beforeEach(() => {
  localStorage.clear();
  restart();
  broken = [];
  asked = 0;
  vi.stubGlobal("Image", FakeImage);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the posters Home shows for a streaming service", () => {
  it("are three, and the same three until the app is started again", async () => {
    const a = ask(titles(30));
    expect(knownHand(a, "netflix")).toBeNull();
    const first = await serviceHand(a, "netflix");
    expect(new Set(first).size).toBe(3);
    expect(await serviceHand(a, "netflix")).toEqual(first);
    expect(knownHand(a, "netflix")).toEqual(first);
  });

  it("are others at every start, and the service's list is asked for only once in twelve starts", async () => {
    const a = ask(titles(50));
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      restart();
      seen.push(...(await serviceHand(a, "netflix")));
    }
    expect(new Set(seen).size).toBe(36);
    expect(asked).toBe(1);
    expect(seen.every((p) => Number(p.slice(1)) < 36)).toBe(true); // the top of the list only
    restart();
    const next = await serviceHand(a, "netflix");
    expect(asked).toBe(2);
    expect(seen.slice(-12).filter((p) => next.includes(p))).toEqual([]); // a new deck does not begin with what was shown last
  });

  it("asks for the list again after two days", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const a = ask(titles(30));
    await serviceHand(a, "netflix");
    restart();
    vi.setSystemTime(Date.now() + 3 * 24 * 60 * 60_000);
    await serviceHand(a, "netflix");
    expect(asked).toBe(2);
  });

  it("leaves out what has been watched, titles without a poster and posters that do not load", async () => {
    broken = ["p3"];
    const hand = await serviceHand(ask([title(0), title(1), title(2, { posterUrl: null }), title(3), title(4), title(5)], { watched: new Set(["tt0"]) }), "netflix");
    expect([...hand].sort()).toEqual(["p1", "p4", "p5"]);
  });

  it("are not the ones another service shows, while there are others", async () => {
    const a = ask(titles(6));
    const both = [...(await serviceHand(a, "netflix")), ...(await serviceHand(a, "max"))];
    expect(new Set(both).size).toBe(6);
  });

  it("with blocked genres are only titles whose genres are known to be fine, also when a deck from before the block is kept", async () => {
    const horror = { id: "horror", name: "Horror" };
    const comedy = { id: "comedy", name: "Comedy" };
    const items = [title(0, { genres: [horror] }), title(1, { genres: [comedy] }), title(2), title(3, { genres: [comedy] }), title(4, { genres: [comedy, horror] })];
    await serviceHand(ask(items), "netflix");
    restart();
    const hand = await serviceHand(ask(items, { blocked: new Set(["horror"]) }), "netflix");
    expect([...hand].sort()).toEqual(["p1", "p3"]);
  });

  it("are none for a service with nothing, which is asked again next time; offline the deck is kept", async () => {
    expect(await serviceHand(ask([]), "netflix")).toEqual([]);
    const a = ask(titles(3));
    broken = ["p0", "p1", "p2"];
    expect(await serviceHand(a, "netflix")).toEqual([]);
    broken = [];
    expect((await serviceHand(a, "netflix")).length).toBe(3);
  });
});
