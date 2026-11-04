import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as admin from "../../state/admin";
import { resetWatchingFeed } from "../../state/watchingFeed";
import { WatchingView } from "./WatchingView";

// A plain function (not a spy), so a rejection is only ever seen by the component's own handler.
let answer: () => Promise<admin.WatchingList> = async () => ({ windowSeconds: 45, watching: [] });
let recent: () => Promise<admin.AdminUserDetail[]> = async () => [];
vi.mock("../../state/admin", async (original) => ({ ...(await original<typeof admin>()), fetchWatching: () => answer(), fetchRecentWatchers: () => recent() }));
const respond = (fn: () => Promise<admin.WatchingList>) => { answer = fn; };
const respondRecent = (fn: () => Promise<admin.AdminUserDetail[]>) => { recent = fn; };

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
/** A person's account details with one title saved `m` minutes ago. */
const detail = (m: number, over: Partial<admin.AdminUserDetail["user"]> = {}): admin.AdminUserDetail => ({
  user: { id: "u9", email: "lee@example.com", displayName: "Lee", createdAt: minutesAgo(9999), isAdmin: false, plan: null, plusUntil: null, cancelling: false, profiles: 1, addons: 1, continueWatching: 1, lastSeenAt: minutesAgo(m), devices: [], plusStatus: null, hasStripeSubscription: false, ...over },
  profiles: [{ id: "main", name: "Lee", kind: "adult", avatar: "fox", isDefault: true, hasPin: false, createdAt: minutesAgo(9999) }],
  devices: [{ name: "Pixel", platform: "android", appVersion: "0.2.0", lastSeenAt: minutesAgo(m), createdAt: minutesAgo(9999), revokedAt: null }],
  addons: [],
  continueWatching: [{ profileId: "main", title: "Severance", contentType: "TV_SHOW", seasonNumber: 1, episodeNumber: 3, episodeTitle: "In Perpetuity", positionMs: 600_000, durationMs: 3_000_000, lastWatchedAt: minutesAgo(m) }],
  history: [],
  myListCount: 0,
});

const row = (over: Partial<admin.WatchingNow> = {}): admin.WatchingNow => ({
  deviceId: "d1", userId: "u1", email: "sam@example.com", displayName: "Sam", platform: "fire_tv", deviceName: "Fire TV Stick", appVersion: "0.5.1",
  lastProgressAt: new Date().toISOString(), title: "Ted Lasso", contentType: "TV_SHOW", seasonNumber: 2, episodeNumber: 4, episodeTitle: "Beard After Hours",
  profileName: "Sam", positionMs: 900_000, durationMs: 3_000_000, ...over,
});

beforeEach(() => {
  resetWatchingFeed();
  respond(async () => ({ windowSeconds: 45, watching: [] }));
  respondRecent(async () => []);
});
afterEach(() => {
  cleanup();
  resetWatchingFeed();
});

describe("WatchingView", () => {
  it("shows who is watching, what, and how far in", async () => {
    respond(async () => ({ windowSeconds: 45, watching: [row(), row({ deviceId: "d2", userId: "u2", email: "kim@example.com", displayName: null, platform: "web", appVersion: "web", title: "The Film", contentType: "MOVIE", seasonNumber: null, episodeNumber: null, episodeTitle: null, positionMs: null, durationMs: null })] }));
    render(<WatchingView onOpenUser={() => undefined} />);
    expect(await screen.findByText("Ted Lasso")).toBeInTheDocument();
    expect(screen.getByText("S2 E4 · Beard After Hours")).toBeInTheDocument();
    expect(screen.getByText("Fire TV 0.5.1")).toBeInTheDocument();
    expect(screen.getByText("The Film")).toBeInTheDocument();
    expect(screen.getByText("Movie")).toBeInTheDocument();
    expect(document.querySelector(".dd-watchhead .dd-sub")?.textContent).toContain("2 people watched something in the last 15 minutes");
  });
  it("says so when nobody is watching", async () => {
    respond(async () => ({ windowSeconds: 45, watching: [] }));
    render(<WatchingView onOpenUser={() => undefined} />);
    expect(await screen.findByText(/Nobody has watched anything in the last 15 minutes/)).toBeInTheDocument();
  });
  it("pressing a card opens that person", async () => {
    respond(async () => ({ windowSeconds: 45, watching: [row()] }));
    const open = vi.fn();
    render(<WatchingView onOpenUser={open} />);
    fireEvent.click(await screen.findByRole("button", { name: "Open sam@example.com" }));
    expect(open).toHaveBeenCalledWith("u1");
  });
  it("does not make up a title it does not know", async () => {
    respond(async () => ({ windowSeconds: 45, watching: [row({ title: null, positionMs: null, durationMs: null, seasonNumber: null, episodeNumber: null, episodeTitle: null })] }));
    render(<WatchingView onOpenUser={() => undefined} />);
    expect(await screen.findByText("Title not known")).toBeInTheDocument();
  });
  it("says when it could not load", async () => {
    respond(() => Promise.reject(new Error("x")));
    respondRecent(() => Promise.reject(new Error("x")));
    render(<WatchingView onOpenUser={() => undefined} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load who is watching");
  });
  it("includes someone who watched a few minutes ago, who is not playing now", async () => {
    respondRecent(async () => [detail(6)]);
    render(<WatchingView onOpenUser={() => undefined} />);
    expect(await screen.findByText("Severance")).toBeInTheDocument();
    expect(screen.getByText("6 min ago")).toBeInTheDocument();
    expect(screen.getByText("S1 E3 · In Perpetuity")).toBeInTheDocument();
    expect(document.querySelector(".dd-watchhead .dd-sub")?.textContent).toContain("1 person watched something in the last 15 minutes · 0 are watching right now");
    expect(document.querySelector(".dd-live-dot")).toBeNull();
  });
  it("leaves out someone whose last watching was longer ago than 15 minutes", async () => {
    respondRecent(async () => [detail(40)]);
    render(<WatchingView onOpenUser={() => undefined} />);
    expect(await screen.findByText(/Nobody has watched anything in the last 15 minutes/)).toBeInTheDocument();
  });
  it("still shows who is watching now when the last 15 minutes can't be read", async () => {
    respond(async () => ({ windowSeconds: 45, watching: [row()] }));
    respondRecent(() => Promise.reject(new Error("x")));
    render(<WatchingView onOpenUser={() => undefined} />);
    expect(await screen.findByText("Ted Lasso")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Showing who is watching right now");
  });
});
