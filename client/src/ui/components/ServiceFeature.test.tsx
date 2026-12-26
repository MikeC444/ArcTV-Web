import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { groupHeading, SERVICE_FEATURES } from "../../domain/serviceFeatures";
import { streamingServiceById } from "../../domain/streamingServices";
import type { NewEpisode } from "../../state/serviceGroups";
import { forgetServiceGroups } from "../../state/serviceGroups";
import { latest, mondayOf, oncePerShow, ServiceFeature } from "./ServiceFeature";

const api = vi.hoisted(() => vi.fn());
vi.mock("../../lib/api", async (original) => ({ ...(await original<object>()), api }));

const title = (n: number, extra = {}) => ({ imdbId: `tt${n}`, type: "TV_SHOW", title: `Show ${n}`, year: 2020, rating: 8, overview: "About it", poster: null, backdrop: null, genres: ["Drama"], ...extra });
const page = (items: unknown[], available = true) => ({ available, items, page: 1, totalPages: 1 });
const show = (service: string, props: Partial<Parameters<typeof ServiceFeature>[0]> = {}) =>
  render(
    <MemoryRouter>
      <ServiceFeature service={service} kind="" providerId="p" group={null} onGroup={vi.fn()} {...props} />
    </MemoryRouter>,
  );
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 26, 12) }); // a Saturday
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  Element.prototype.scrollTo = () => undefined; // not in jsdom
  forgetServiceGroups();
  api.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a streaming service's own row", () => {
  it("belongs to services that exist, and names what was chosen", () => {
    expect(Object.keys(SERVICE_FEATURES).filter((id) => !streamingServiceById(id))).toEqual([]);
    expect(groupHeading("disney", "Disney+", "pixar")).toBe("Pixar on Disney+");
    expect(groupHeading("max", "HBO Max", "originals")).toBe("HBO Originals");
    expect(groupHeading("max", "HBO Max", "dc")).toBe("DC on HBO Max");
    for (const [service, group] of [["disney", "nope"], ["disney", null], ["hulu", "x"], ["constructor", "name"]] as const) expect(groupHeading(service, "X", group)).toBeNull();
  });

  it("picks a tile, and lets go of it again", async () => {
    api.mockResolvedValue(page([title(1)]));
    const onGroup = vi.fn();
    const { rerender } = show("disney", { onGroup });
    await settle();
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Disney", "Pixar", "Marvel", "Star Wars", "National Geographic"]);
    fireEvent.click(screen.getByRole("button", { name: "Pixar" }));
    expect(onGroup).toHaveBeenLastCalledWith("pixar");
    rerender(
      <MemoryRouter>
        <ServiceFeature service="disney" kind="" providerId="p" group="pixar" onGroup={onGroup} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Pixar" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Pixar" }));
    expect(onGroup).toHaveBeenLastCalledWith(null);
  });

  it("is left out where the server cannot list it, for the other kind of title, and for services without one", async () => {
    api.mockResolvedValue(page([], false));
    const { container } = show("disney");
    await settle();
    expect(container.innerHTML).toBe("");
    for (const [service, kind] of [["shudder", "TV_SHOW"], ["apple", "MOVIE"], ["sky", ""]] as const) expect(show(service, { kind }).container.innerHTML).toBe("");
  });

  it("moves Prime's spotlight on by itself until it is pointed at", async () => {
    api.mockResolvedValue(page([1, 2, 3, 4, 5].map((n) => title(n))));
    show("prime");
    await settle();
    const chosen = () => within(screen.getByRole("group", { name: "Choose a show" })).getByRole("button", { pressed: true }).textContent;
    expect(chosen()).toBe("Show 1");
    await act(async () => void (await vi.advanceTimersByTimeAsync(8000)));
    expect(chosen()).toBe("Show 2");
    fireEvent.focus(screen.getByRole("button", { name: "Show 4" }));
    fireEvent.click(screen.getByRole("button", { name: "Show 4" }));
    await act(async () => void (await vi.advanceTimersByTimeAsync(20_000)));
    expect(chosen()).toBe("Show 4");
    expect(screen.getByRole("button", { name: "Play Show 4" })).toBeTruthy();
  });

  it("brings the picture at the side to the middle first, and only then opens it", async () => {
    api.mockResolvedValue(page([1, 2, 3, 4, 5].map((n) => title(n))));
    const { container } = show("apple");
    await settle();
    const middle = () => container.querySelector('.svcf__slide[data-at="0"] a')!.getAttribute("aria-label");
    expect(middle()).toBe("Show 1 (2020)");
    const second = container.querySelector('.svcf__slide[data-at="1"] a')!;
    fireEvent.pointerDown(second);
    expect(fireEvent.click(second)).toBe(false); // stopped: it does not open
    expect(middle()).toBe("Show 2 (2020)");
    expect(container.querySelectorAll(".svcf__slide[inert]")).toHaveLength(2);
  });

  it("moves Apple's pictures on by themselves, around and around, but not under the mouse or with less motion", async () => {
    api.mockResolvedValue(page([1, 2, 3].map((n) => title(n))));
    const { container, unmount } = show("apple");
    await settle();
    const middle = () => container.querySelector('.svcf__slide[data-at="0"] a')!.getAttribute("aria-label");
    const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    expect(middle()).toBe("Show 1 (2020)");
    await wait(3000);
    expect(middle()).toBe("Show 2 (2020)");
    fireEvent.pointerEnter(container.querySelector(".svcf__ring")!);
    await wait(10_000);
    expect(middle()).toBe("Show 2 (2020)");
    fireEvent.pointerLeave(container.querySelector(".svcf__ring")!);
    await wait(3000);
    await wait(3000);
    expect(middle()).toBe("Show 1 (2020)");
    unmount();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const still = show("apple");
    await settle();
    await wait(10_000);
    expect(still.container.querySelector('.svcf__slide[data-at="0"] a')!.getAttribute("aria-label")).toBe("Show 1 (2020)");
  });
});

const episode = (id: string, airs: Date, weight = 50, number = 1): NewEpisode => ({ content: { id, title: id, type: "TV_SHOW", description: "", posterUrl: null, backdropUrl: null, genres: [], cast: [], seasons: [], watched: false, providerId: "p" }, season: 1, number, airs, weight });

describe("new episodes", () => {
  const now = new Date(2026, 11, 26, 12);
  it("starts the week on Monday", () => {
    expect(mondayOf(now)).toEqual(new Date(2026, 11, 21));
    expect(mondayOf(new Date(2026, 11, 27, 23))).toEqual(new Date(2026, 11, 21));
    expect(mondayOf(new Date(2026, 11, 28))).toEqual(new Date(2026, 11, 28));
  });
  it("lists a show once, with its newest episode, the best known first", () => {
    const list = oncePerShow([episode("a", new Date(2026, 11, 26, 1), 10, 1), episode("a", new Date(2026, 11, 26, 2), 10, 2), episode("b", now, 90)]);
    expect(list.map((e) => [e.content.id, e.number])).toEqual([["b", 1], ["a", 2]]);
  });
  it("says how long ago each came out, today first, and nothing that has yet to air", () => {
    const list = latest([episode("old", new Date(2026, 11, 23, 9), 99), episode("today", new Date(2026, 11, 26, 9), 1), episode("yesterday", new Date(2026, 11, 25, 23), 5), episode("later", new Date(2026, 11, 26, 20), 99)], now);
    expect(list.map((e) => [e.content.id, e.when, e.fresh])).toEqual([["today", "Today", true], ["yesterday", "Yesterday", false], ["old", "Wednesday", false]]);
  });
  it("shows Crunchyroll's week, and all of a day when it is pressed", async () => {
    const raw = (id: string, airs: Date, weight: number) => ({ imdbId: id, show: `Show ${id}`, year: 2024, overview: "", poster: null, genres: [], season: 1, number: 3, airs: airs.toISOString(), weight });
    api.mockResolvedValue({ available: true, episodes: [raw("tt1", new Date(2026, 11, 21, 9), 10), raw("tt2", new Date(2026, 11, 21, 10), 80), raw("tt3", new Date(2026, 11, 26, 17), 50)] });
    show("crunchyroll");
    await settle();
    expect(String(api.mock.calls[0]![0])).toContain("from=2026-12-21");
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("aria-label") ?? a.textContent)).toEqual(["Air times from TVmaze", "Show tt2, S1 E3, Out now", expect.stringMatching(/^Show tt3, S1 E3, .*5:00/)]);
    expect((screen.getByRole("button", { name: "Tuesday, 0 new" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Monday, 2 new" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});
