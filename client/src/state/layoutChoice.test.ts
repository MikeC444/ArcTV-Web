import { beforeEach, describe, expect, it, vi } from "vitest";

const load = async () => {
  vi.resetModules();
  return (await import("./layoutChoice")).useLayoutChoice;
};

describe("the layout choice", () => {
  beforeEach(() => localStorage.clear());

  it("is modern until the person chooses otherwise, and is remembered on this device", async () => {
    let store = await load();
    expect(store.getState().choice).toBe("modern");
    store.getState().setChoice("original");
    store = await load();
    expect(store.getState().choice).toBe("original");
    store.getState().setChoice("modern");
    expect((await load()).getState().choice).toBe("modern");
  });

  it("falls back to modern when what is stored makes no sense", async () => {
    for (const bad of ['"huge"', "{}", "not json"]) {
      localStorage.setItem("mtv:v1:layout", bad);
      expect((await load()).getState().choice).toBe("modern");
    }
  });
});
