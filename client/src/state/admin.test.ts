import { describe, expect, it } from "vitest";
import { timeAgo } from "../lib/format";
import { adminUsersQuery, filtersActive, newestVersion, NO_FILTERS, platformSplit, watchCards, windowLabel, type AdminUserDetail, type WatchingNow } from "./admin";

describe("newestVersion", () => {
  it("compares dotted numbers properly and ignores web / unknown", () => {
    expect(newestVersion(["0.1.9", "0.1.10", "0.1.7"])).toBe("0.1.10");
    expect(newestVersion(["0.2", "0.1.9"])).toBe("0.2");
    expect(newestVersion(["web", "unknown"])).toBeNull();
    expect(newestVersion(["unknown", "0.1.6", "web"])).toBe("0.1.6");
    expect(newestVersion([])).toBeNull();
  });
});

describe("timeAgo", () => {
  const now = Date.parse("2026-10-04T12:00:00Z");
  it("reads naturally", () => {
    expect(timeAgo(null, now)).toBe("never");
    expect(timeAgo("2026-10-04T11:59:40Z", now)).toBe("just now");
    expect(timeAgo("2026-10-04T11:55:00Z", now)).toBe("5 min ago");
    expect(timeAgo("2026-10-04T09:00:00Z", now)).toBe("3 h ago");
    expect(timeAgo("2026-10-02T12:00:00Z", now)).toBe("2 d ago");
    expect(timeAgo("garbage", now)).toBe("never");
  });
});

describe("user list filters", () => {
  it("send only what is set, and know when any is on", () => {
    expect(filtersActive(NO_FILTERS)).toBe(false);
    expect(adminUsersQuery(NO_FILTERS, 50, 0)).toBe("limit=50&offset=0");
    const f = { ...NO_FILTERS, q: "sam", plan: "free" as const, device: "fire_tv|0.1.7", seen: "7d" as const };
    expect(filtersActive(f)).toBe(true);
    expect(adminUsersQuery(f, 50, 100)).toBe("q=sam&plan=free&device=fire_tv%7C0.1.7&seen=7d&limit=50&offset=100");
  });
});

describe("live counts", () => {
  it("writes a platform split biggest first, and nothing when nobody", () => {
    const name = (p: string) => (p === "fire_tv" ? "Fire TV" : p === "web" ? "Web" : p);
    expect(platformSplit({ web: 1, fire_tv: 3 }, name)).toBe("Fire TV 3 · Web 1");
    expect(platformSplit({ web: 0 }, name)).toBe("");
    expect(platformSplit({}, name)).toBe("");
  });
  it("names the windows plainly", () => {
    expect(windowLabel(300)).toBe("5 minutes");
    expect(windowLabel(45)).toBe("45 seconds");
    expect(windowLabel(60)).toBe("1 minute");
  });
});

describe("watchCards (who watched in the last 15 minutes)", () => {
  const now = Date.parse("2026-11-04T12:00:00Z");
  const ago = (m: number) => new Date(now - m * 60_000).toISOString();
  const detail = (id: string, cw: Array<{ title: string; m: number; pos?: number }>, history: Array<{ title: string; m: number; pos?: number; completed?: boolean }> = []): AdminUserDetail =>
    ({
      user: { id, email: `${id}@example.com`, displayName: id.toUpperCase() },
      profiles: [{ id: "main", name: "Main" }],
      devices: [
        { name: "Old phone", platform: "android", appVersion: "0.1.0", lastSeenAt: ago(500) },
        { name: "Stick", platform: "fire_tv", appVersion: "0.5.1", lastSeenAt: ago(2) },
      ],
      continueWatching: cw.map((c) => ({ profileId: "main", title: c.title, contentType: "MOVIE", seasonNumber: null, episodeNumber: null, episodeTitle: null, positionMs: c.pos ?? 60_000, durationMs: 600_000, lastWatchedAt: ago(c.m) })),
      history: history.map((h) => ({ profileId: "main", title: h.title, contentType: "MOVIE", seasonNumber: null, episodeNumber: null, positionMs: h.pos ?? 60_000, durationMs: 600_000, completed: h.completed ?? false, watchedAt: ago(h.m) })),
    }) as unknown as AdminUserDetail;
  const liveRow = (userId: string, over: Partial<WatchingNow> = {}): WatchingNow =>
    ({ deviceId: `d-${userId}`, userId, email: `${userId}@example.com`, displayName: userId.toUpperCase(), platform: "web", deviceName: "Chrome", appVersion: "web", lastProgressAt: ago(0), title: "Live title", contentType: "MOVIE", seasonNumber: null, episodeNumber: null, episodeTitle: null, profileName: null, positionMs: 5_000, durationMs: 600_000, ...over }) as WatchingNow;

  it("includes people who watched inside the window and leaves out older ones", () => {
    const cards = watchCards([], [detail("a", [{ title: "Recent", m: 5 }]), detail("b", [{ title: "Old", m: 16 }])], now);
    expect(cards.map((c) => c.userId)).toEqual(["a"]);
    expect(cards[0]).toMatchObject({ title: "Recent", live: false, platform: "fire_tv", deviceName: "Stick", profileName: "Main" });
  });
  it("takes a person's latest title and counts the others", () => {
    const cards = watchCards([], [detail("a", [{ title: "Older", m: 10 }, { title: "Newest", m: 2 }], [{ title: "Third", m: 7 }, { title: "Older", m: 10 }])], now);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ title: "Newest", more: 2 });
  });
  it("ignores a history row that never got anywhere", () => {
    expect(watchCards([], [detail("a", [], [{ title: "Opened and left", m: 3, pos: 0 }])], now)).toEqual([]);
    expect(watchCards([], [detail("a", [], [{ title: "Finished", m: 3, pos: 0, completed: true }])], now)).toHaveLength(1);
  });
  it("shows someone playing now as live, with the live title and device, ahead of the rest", () => {
    const cards = watchCards([liveRow("a")], [detail("b", [{ title: "Seen a moment ago", m: 1 }]), detail("a", [{ title: "Earlier title", m: 9 }])], now);
    expect(cards.map((c) => c.userId)).toEqual(["a", "b"]);
    expect(cards[0]).toMatchObject({ live: true, title: "Live title", platform: "web", deviceName: "Chrome", more: 0 });
  });
  it("keeps the saved title when the live row has none", () => {
    const cards = watchCards([liveRow("a", { title: null, positionMs: null, durationMs: null })], [detail("a", [{ title: "Saved title", m: 1 }])], now);
    expect(cards[0]).toMatchObject({ live: true, title: "Saved title", positionMs: 60_000 });
  });
  it("shows a live person even when their account could not be read", () => {
    const cards = watchCards([liveRow("z")], [], now);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ userId: "z", live: true });
  });
});
