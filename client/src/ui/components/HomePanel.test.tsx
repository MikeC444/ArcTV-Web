import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Content, HomeSection } from "../../domain/types";
import { ContentRow } from "./ContentRow";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const title = (id: string, extra: Partial<Content> = {}): Content => ({ id, type: "MOVIE", title: id, description: `${id} story`, posterUrl: `https://p/${id}.jpg`, backdropUrl: `https://b/${id}.jpg`, year: 2020, runtimeMinutes: 46, rating: 8.2, genres: [{ id: "g", name: "Drama" }], cast: [], seasons: [], watched: false, providerId: "a", ...extra });
const section: HomeSection = { id: "s", title: "Popular", style: "STANDARD", items: [title("one"), title("two")] };

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root.render(<MemoryRouter><ContentRow section={section} panels /></MemoryRouter>));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const card = (i: number) => host.querySelectorAll<HTMLElement>(".panel")[i]!;
const move = (el: Element, movementX: number, pointerType = "mouse") => {
  const event = new MouseEvent("pointermove", { bubbles: true });
  Object.defineProperties(event, { movementX: { value: movementX }, movementY: { value: 0 }, pointerType: { value: pointerType } });
  act(() => void el.dispatchEvent(event));
};
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const open = () => Array.from(host.querySelectorAll(".panel[data-open]")).map((el) => el.querySelector(".card__title")!.textContent);

describe("HomePanel", () => {
  it("opens after the mouse rests on it, with its facts, description and rating", () => {
    move(card(0), 4);
    wait(100);
    expect(open()).toEqual([]);
    wait(200);
    expect(open()).toEqual(["one"]);
    expect(Array.from(card(0).querySelectorAll(".panel__facts span")).map((s) => s.textContent)).toEqual(["Movie", "Drama", "2020", "46m"]);
    expect(card(0).querySelector(".panel__desc")!.textContent).toBe("one story");
    expect(card(0).querySelector(".panel__note")!.textContent).toContain("8.2 on IMDb");
  });

  it("stays closed for a touch, and when the page scrolls it under a resting mouse", () => {
    move(card(0), 0);
    move(card(1), 5, "touch");
    wait(1000);
    expect(open()).toEqual([]);
  });

  it("keeps one open per row and marks the row, which makes the room below", () => {
    move(card(0), 4);
    wait(300);
    expect(host.querySelector(".row")!.getAttribute("data-open")).toBe("true");
    move(card(1), 4);
    wait(100); // quicker, as the row is already open
    expect(open()).toEqual(["two"]);
  });
});
