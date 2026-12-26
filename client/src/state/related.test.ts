import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadRelated } from "./related";

const api = vi.hoisted(() => vi.fn());
vi.mock("../lib/api", () => ({ api }));
const item = (id: string) => ({ imdbId: id, title: id });
const ask = (ids: string[], enough = 5) => loadRelated(ids.map((id) => ({ id, type: "MOVIE" as const })), 4000, enough);

describe("loadRelated", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    api.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("asks once, then answers from what it kept", async () => {
    api.mockResolvedValue({ available: true, items: [item("tt9")] });
    expect((await ask(["tt1", "tt2", "custom:3"])).get("tt1")).toEqual([item("tt9")]);
    expect(api.mock.calls.map((c) => c[0])).toEqual(["/similar?imdbId=tt1&type=MOVIE", "/similar?imdbId=tt2&type=MOVIE"]);
    expect([...(await ask(["tt1", "tt2"])).keys()]).toEqual(["tt1", "tt2"]);
    expect(api).toHaveBeenCalledTimes(2);
  });

  it("does not wait longer than it may, and keeps what comes later for the next time", async () => {
    api.mockImplementation((path: string) => new Promise((done) => setTimeout(() => done({ available: true, items: [item("tt9")] }), path.includes("tt1&") ? 1000 : 9000)));
    const answer = ask(["tt1", "tt2"]);
    await vi.advanceTimersByTimeAsync(4000);
    expect([...(await answer).keys()]).toEqual(["tt1"]);
    await vi.advanceTimersByTimeAsync(6000);
    expect([...(await ask(["tt1", "tt2"])).keys()].sort()).toEqual(["tt1", "tt2"]);
    expect(api).toHaveBeenCalledTimes(2);
  });

  it("does not wait at all with enough of them kept", async () => {
    api.mockResolvedValueOnce({ available: true, items: [item("tt9")] });
    await ask(["tt1"]);
    api.mockImplementation(() => new Promise(() => undefined));
    expect([...(await ask(["tt1", "tt2"], 1)).keys()]).toEqual(["tt1"]);
  });

  it("leaves out what cannot be had", async () => {
    api.mockResolvedValueOnce({ available: false, items: [] }).mockRejectedValueOnce(new Error("offline"));
    expect((await ask(["tt3", "tt4"])).size).toBe(0);
  });
});
