import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { MemoryRouter, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useTabTransition } from "./tabTransition";

let go: NavigateFunction;
const moved: { what: string; frames: Record<string, unknown>[]; cancel: ReturnType<typeof vi.fn> }[] = [];

function Shell() {
  const main = useRef<HTMLElement>(null);
  go = useNavigate();
  useTabTransition(main);
  return (
    <main ref={main} data-testid="main">
      <div>
        <div className="light" style={{ position: "fixed" }} />
        <div className="content" />
      </div>
    </main>
  );
}
const visit = (to: string | number) => act(() => void go(to as string));

beforeEach(() => {
  moved.length = 0;
  HTMLElement.prototype.animate = function (this: HTMLElement, frames: unknown) {
    const cancel = vi.fn();
    moved.push({ what: this.className || this.tagName, frames: frames as Record<string, unknown>[], cancel });
    return { cancel } as unknown as Animation;
  };
  render(<MemoryRouter initialEntries={["/"]}><Shell /></MemoryRouter>);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
});

it("brings the page of another tab forward: it fades in and its content grows from the middle of the screen, not the light fixed behind it", () => {
  expect(moved).toHaveLength(0); // the first page is simply there
  visit("/movies");
  expect(moved.map((m) => [m.what, Object.keys(m.frames[0]!)[0]])).toEqual([["MAIN", "opacity"], ["content", "transform"]]);
  expect(moved[1]!.frames[0]).toEqual({ transform: "scale(0.94)", transformOrigin: `${window.innerWidth / 2}px ${window.innerHeight / 2}px` });
});

it("moves the page that takes the place of a placeholder too, once each, until it is done", async () => {
  visit("/movies");
  moved.length = 0;
  const main = document.querySelector("main")!;
  const page = document.createElement("div");
  page.innerHTML = '<div class="real"></div>';
  main.replaceChildren(page);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(moved.map((m) => m.what)).toEqual(["real"]);
  main.append(document.createElement("p"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(moved).toHaveLength(1);
});

it("stops the one before when tabs are pressed quickly", () => {
  visit("/movies");
  visit("/tv");
  expect(moved.map((m) => m.cancel.mock.calls.length)).toEqual([1, 1, 0, 0]);
});

it("leaves Back, pages that are not tabs, and reduced motion alone", () => {
  visit("/movies");
  moved.length = 0;
  visit(-1);
  visit("/streaming/netflix");
  visit("/settings/account");
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  visit("/tv");
  expect(moved).toHaveLength(0);
});
