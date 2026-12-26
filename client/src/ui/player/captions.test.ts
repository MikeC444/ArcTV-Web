import { describe, expect, it } from "vitest";
import { dropCues, liftCues, type MovableCue } from "./captions";

const cue = (startTime: number, text: string, line: number | "auto" = "auto"): MovableCue => ({ startTime, endTime: startTime + 4, text, line });

describe("captions above the player's bar", () => {
  it("moves up the ones shown now and soon, a two-line one starting a line higher, and puts them back", () => {
    const now = cue(10, "One line");
    const two = cue(14, "Two\nlines");
    const past = cue(2, "Gone");
    const later = cue(500, "Later");
    const was = new Map<MovableCue, number | "auto">();
    liftCues([past, now, two, later], 11, 4, was);
    expect([past.line, now.line, two.line, later.line]).toEqual(["auto", -5, -6, "auto"]);
    liftCues([past, now, two, later], 12, 5, was); // the window changed size: counted from where they were, not from where they are
    expect([now.line, two.line]).toEqual([-6, -7]);
    dropCues(was);
    expect([now.line, two.line]).toEqual(["auto", "auto"]);
    expect(was.size).toBe(0);
  });

  it("leaves a caption that was placed elsewhere on purpose", () => {
    const top = cue(10, "[sign]", 0);
    const high = cue(10, "[song]", -12);
    const low = cue(10, "Low", -1);
    liftCues([top, high, low], 11, 4, new Map());
    expect([top.line, high.line, low.line]).toEqual([0, -12, -5]);
  });
});
