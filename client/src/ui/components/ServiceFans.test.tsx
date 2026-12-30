import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceFans } from "./ServiceFans";

const state = vi.hoisted(() => ({ services: ["netflix", "canal"] as string[], serviceHand: vi.fn(), knownHand: vi.fn() }));
vi.mock("../../state/serviceHand", () => ({ serviceHand: state.serviceHand, knownHand: state.knownHand }));
vi.mock("../../state/hooks", () => ({ useVisibleStreamingServices: () => state.services, useWatchedIds: () => new Set() }));

let reach: (() => void)[] = [];
class FakeIntersection {
  constructor(private readonly tell: (entries: { isIntersecting: boolean }[]) => void) {}
  observe() {
    reach.push(() => this.tell([{ isIntersecting: true }]));
  }
  disconnect() {}
}
class FakeResize {
  observe() {}
  disconnect() {}
}
const show = () => render(<MemoryRouter><ServiceFans /></MemoryRouter>);

beforeEach(() => {
  reach = [];
  state.services = ["netflix", "canal"];
  state.serviceHand.mockReset().mockImplementation(async (_ask: unknown, id: string) => [`${id}-0`, `${id}-1`, `${id}-2`]);
  state.knownHand.mockReset().mockReturnValue(null);
  vi.stubGlobal("IntersectionObserver", FakeIntersection);
  vi.stubGlobal("ResizeObserver", FakeResize);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const posters = (container: HTMLElement) => Array.from(container.querySelectorAll(".fan__card img")).map((i) => i.getAttribute("src"));

describe("the streaming services as hands of posters", () => {
  it("are the ones chosen, in that order, each a link to its page; one without a logo shows its name", () => {
    show();
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/streaming/netflix", "/streaming/canal"]);
    expect(screen.getByRole("link", { name: "Netflix titles" })).toBeTruthy();
    expect(screen.getByText("Canal+")).toBeTruthy();
  });

  it("ask for a service's posters only once it is near the screen", async () => {
    const { container } = show();
    expect(state.serviceHand).not.toHaveBeenCalled();
    await act(async () => reach[0]!());
    expect(state.serviceHand.mock.calls.map((c) => c[1])).toEqual(["netflix"]);
    expect(posters(container)).toEqual(["netflix-1", "netflix-2", "netflix-0"]); // the middle one lies on top
  });

  it("have this start's posters at once when Home opens again", () => {
    state.knownHand.mockImplementation((_ask: unknown, id: string) => [`${id}-0`]);
    expect(posters(show().container)).toEqual(["netflix-0", "canal-0"]);
  });

  it("take no room when every service is turned off", () => {
    state.services = [];
    expect(show().container.innerHTML).toBe("");
  });
});
