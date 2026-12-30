import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Content } from "../../domain/types";
import { ServicesBar, ServiceTitle } from "./HeroServices";
import { useServiceChannel } from "./useServiceChannel";

const state = vi.hoisted(() => ({ servicePreview: vi.fn() }));
vi.mock("../../state/servicePreview", () => state);

const content = (service: string): Content => ({ id: `tt-${service}`, type: "TV_SHOW", title: `Top of ${service}`, description: "", posterUrl: null, backdropUrl: "https://x/b.jpg", year: 2024, genres: [], cast: [], seasons: [], watched: false, providerId: "a" });

class FakeObserver {
  observe() {}
  disconnect() {}
  unobserve() {}
}
/** jsdom has no PointerEvent: a minimal one that carries the pointer's kind. */
class FakePointerEvent extends MouseEvent {
  readonly pointerType: string;
  constructor(type: string, init: MouseEventInit & { pointerType?: string } = {}) {
    super(type, init);
    this.pointerType = init.pointerType ?? "";
  }
}

function Card({ services }: { services: string[] }) {
  const channel = useServiceChannel(services);
  return (
    <section onMouseLeave={() => channel.point(null, 400)} onMouseEnter={() => channel.cancel("leave")} data-testid="card">
      {channel.shown ? <ServiceTitle preview={channel.shown} under={channel.under} leaving={channel.leaving} /> : null}
      <ServicesBar services={services} channel={channel} />
    </section>
  );
}
const show = (services = ["netflix", "disney", "hulu"]) =>
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<Card services={services} />} />
        <Route path="/streaming/:id" element={<p>The service&apos;s page</p>} />
      </Routes>
    </MemoryRouter>,
  );
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const link = (name: string) => screen.getByRole("link", { name: `${name} titles` });
const mouse = { pointerType: "mouse" };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", FakeObserver);
  vi.stubGlobal("PointerEvent", FakePointerEvent);
  state.servicePreview.mockReset().mockImplementation(async (_ask: unknown, service: string) => ({ service, content: content(service), picture: "https://x/b.jpg" }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the streaming services in the featured card", () => {
  it("lists the services in the order given, each a link to its page", () => {
    show(["hulu", "netflix"]);
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/streaming/hulu", "/streaming/netflix"]);
  });

  it("shows a title of the service the mouse rests on, and the featured titles again once it has left the card", async () => {
    show();
    fireEvent.pointerEnter(link("Netflix"), mouse);
    await wait(100);
    expect(screen.queryByText("Popular on Netflix")).toBeNull();
    await wait(100);
    expect(screen.getByText("Popular on Netflix")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Top of netflix" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open Netflix" }).getAttribute("href")).toBe("/streaming/netflix");
    fireEvent.mouseLeave(screen.getByTestId("card"));
    await wait(300);
    fireEvent.mouseEnter(screen.getByTestId("card")); // back in time
    await wait(1000);
    expect(screen.getByText("Popular on Netflix")).toBeTruthy();
    fireEvent.mouseLeave(screen.getByTestId("card"));
    await wait(1000);
    expect(screen.queryByText("Popular on Netflix")).toBeNull();
  });

  it("does nothing for services the mouse only crosses, also on the way up to the title's buttons", async () => {
    show();
    fireEvent.pointerEnter(link("Disney+"), mouse);
    await wait(80);
    fireEvent.pointerEnter(link("Netflix"), mouse);
    await wait(200);
    expect(state.servicePreview.mock.calls.map((c) => c[1])).toEqual(["netflix"]);
    fireEvent.pointerEnter(link("Disney+"), mouse);
    fireEvent.pointerLeave(document.querySelector(".svcbar")!, mouse);
    await wait(1000);
    expect(screen.getByText("Popular on Netflix")).toBeTruthy();
    expect(screen.queryByText("Popular on Disney+")).toBeNull();
  });

  it("shows the title when the mouse was already there (back from the service's page), as soon as it moves, however much it moves", async () => {
    show();
    for (let i = 0; i < 5; i++) {
      fireEvent.pointerMove(link("Netflix"), mouse);
      await wait(50);
    }
    expect(screen.getByText("Popular on Netflix")).toBeTruthy();
    fireEvent.pointerMove(link("Netflix"), mouse);
    await wait(500);
    expect(state.servicePreview).toHaveBeenCalledTimes(1);
  });

  it("shows only the last one pointed at when an earlier one answers late", async () => {
    let late: (value: unknown) => void = () => {};
    state.servicePreview.mockImplementationOnce(() => new Promise((resolve) => (late = resolve)));
    show();
    fireEvent.pointerEnter(link("Netflix"), mouse);
    await wait(200);
    fireEvent.pointerEnter(link("Hulu"), mouse);
    await wait(200);
    await act(async () => late({ service: "netflix", content: content("netflix"), picture: "x" }));
    await wait(400);
    expect(screen.getByText("Popular on Hulu")).toBeTruthy();
    expect(screen.queryByText("Popular on Netflix")).toBeNull();
  });

  it("goes back to the featured titles for a service with nothing to show", async () => {
    show();
    fireEvent.pointerEnter(link("Netflix"), mouse);
    await wait(200);
    state.servicePreview.mockResolvedValueOnce(null);
    fireEvent.pointerEnter(link("Hulu"), mouse);
    await wait(600);
    expect(screen.queryByText(/^Popular on/)).toBeNull();
  });

  it("opens the page on a click; a finger's first tap shows the title and its second opens the page", async () => {
    show();
    fireEvent.pointerDown(link("Disney+"), { pointerType: "touch" });
    fireEvent.click(link("Disney+"));
    await wait(50);
    expect(screen.getByText("Popular on Disney+")).toBeTruthy();
    fireEvent.pointerDown(link("Disney+"), { pointerType: "touch" });
    fireEvent.click(link("Disney+"));
    expect(screen.getByText("The service's page")).toBeTruthy();
    cleanup();
    show();
    fireEvent.pointerDown(link("Netflix"), mouse);
    fireEvent.click(link("Netflix"));
    expect(screen.getByText("The service's page")).toBeTruthy();
  });

  it("drops a service's title when the person switches that service off", async () => {
    const view = show();
    fireEvent.pointerEnter(link("Netflix"), mouse);
    await wait(200);
    view.rerender(
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<Card services={["disney"]} />} />
        </Routes>
      </MemoryRouter>,
    );
    await wait(600);
    expect(screen.queryByText("Popular on Netflix")).toBeNull();
  });
});
