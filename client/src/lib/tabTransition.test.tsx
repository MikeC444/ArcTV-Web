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

it("fades the page of another tab in and raises its content, not the light fixed behind it", () => {
  expect(moved).toHaveLength(0); // the first page is simply there
  visit("/movies");
  expect(moved.map((m) => [m.what, Object.keys(m.frames[0]!)[0]])).toEqual([["MAIN", "opacity"], ["content", "transform"]]);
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
