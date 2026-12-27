import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as admin from "../../state/admin";
import { resetWatchingFeed } from "../../state/watchingFeed";

const summary = {
  users: 100, newLast7Days: 5, activeLast7Days: 40, plus: { monthly: 3, yearly: 2, lifetime: 1 }, versions: [],
  live: { online: { users: 4, byPlatform: { fire_tv: 3, web: 1 } }, watching: { users: 1, byPlatform: { fire_tv: 1 } }, onlineWindowSeconds: 300, watchingWindowSeconds: 45 },
} as unknown as admin.AdminSummary;

vi.mock("./useSummary", () => ({ useSummary: () => ({ summary, error: null, updatedAt: Date.now(), refresh: async () => undefined }), useAgo: () => "just now" }));
let recent: () => Promise<admin.AdminUserDetail[]> = async () => [];
vi.mock("../../state/admin", async (original) => ({
  ...(await original<typeof admin>()),
  fetchWatching: async () => ({ windowSeconds: 45, watching: [] }),
  fetchRecentWatchers: () => recent(),
}));
const { Dashboard } = await import("./Dashboard");

const person = (id: string): admin.AdminUserDetail =>
  ({
    user: { id, email: `${id}@example.com`, displayName: id },
    profiles: [{ id: "main", name: id }],
    devices: [{ name: "Stick", platform: "fire_tv", appVersion: "0.5.1", lastSeenAt: new Date().toISOString() }],
    continueWatching: [{ profileId: "main", title: `Title ${id}`, contentType: "MOVIE", seasonNumber: null, episodeNumber: null, episodeTitle: null, positionMs: 60_000, durationMs: 600_000, lastWatchedAt: new Date(Date.now() - 4 * 60_000).toISOString() }],
    history: [],
  }) as unknown as admin.AdminUserDetail;

beforeEach(resetWatchingFeed);
afterEach(() => {
  cleanup();
  resetWatchingFeed();
});

describe("the top bar's watching pill", () => {
  it("shows the same count as the Watching view: everyone who watched in the last 15 minutes", async () => {
    recent = async () => [person("a"), person("b"), person("c")];
    render(
      <MemoryRouter initialEntries={["/admin/addons"]}>
        <Routes><Route path="/admin/*" element={<Dashboard />} /></Routes>
      </MemoryRouter>,
    );
    // until the 15 minutes are read, the live count is all it can say
    expect(screen.getByRole("button", { name: /1 watching/ })).toBeInTheDocument();
    await act(async () => undefined);
    expect(await screen.findByRole("button", { name: /3 watched · 15 min/ })).toBeInTheDocument();
  });
});
