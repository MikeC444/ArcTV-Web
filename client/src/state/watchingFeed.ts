import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { fetchRecentWatchers, fetchWatching, watchCards, type AdminUserDetail, type WatchCard, type WatchingList } from "./admin";

const LIVE_REFRESH_MS = 10_000;
/** The last 15 minutes come from reading each recent person's account, so they refresh less often than the live list. */
const RECENT_REFRESH_MS = 30_000;

interface FeedState {
  live: WatchingList | null;
  details: AdminUserDetail[] | null;
  liveError: boolean;
  recentError: boolean;
  /** When the numbers were last read, so "6 min ago" on a card is worked out from the same moment. */
  now: number;
}

const initial: FeedState = { live: null, details: null, liveError: false, recentError: false, now: Date.now() };
const useFeedStore = create<FeedState>(() => initial);

let watchers = 0;
let timers: number[] = [];

async function loadLive(): Promise<void> {
  try {
    useFeedStore.setState({ live: await fetchWatching(), liveError: false, now: Date.now() });
  } catch {
    useFeedStore.setState({ liveError: true, now: Date.now() });
  }
}
async function loadRecent(): Promise<void> {
  try {
    useFeedStore.setState({ details: await fetchRecentWatchers(), recentError: false, now: Date.now() });
  } catch {
    useFeedStore.setState({ recentError: true, now: Date.now() });
  }
}
function start(): void {
  void loadLive();
  void loadRecent();
  const visible = () => document.visibilityState === "visible";
  timers = [window.setInterval(() => visible() && void loadLive(), LIVE_REFRESH_MS), window.setInterval(() => visible() && void loadRecent(), RECENT_REFRESH_MS)];
}
function stop(): void {
  timers.forEach((t) => window.clearInterval(t));
  timers = [];
}

/** Test hook: forget what was read and stop polling. */
export function resetWatchingFeed(): void {
  stop();
  watchers = 0;
  useFeedStore.setState({ ...initial, now: Date.now() });
}

export interface WatchingFeed {
  /** Everyone who watched in the last 15 minutes, live ones first. */
  cards: WatchCard[];
  /** Nothing has been read yet. */
  loading: boolean;
  /** The last 15 minutes have been read (before that, only the live list can say). */
  recentKnown: boolean;
  liveError: boolean;
  recentError: boolean;
  now: number;
  /** How many are saving progress right now. */
  watchingNow: number;
}

/**
 * Who has watched in the last 15 minutes, shared by the Watching view and the top bar's pill so the two always agree: however many places use it, the
 * numbers are read once (live list every 10 seconds, the 15 minutes every 30) and only while something on screen uses them.
 */
export function useWatchingFeed(): WatchingFeed {
  useEffect(() => {
    watchers++;
    if (watchers === 1) start();
    return () => {
      watchers--;
      if (watchers === 0) stop();
    };
  }, []);
  const { live, details, liveError, recentError, now } = useFeedStore();
  const cards = useMemo(() => watchCards(live?.watching ?? [], details ?? [], now), [live, details, now]);
  return { cards, loading: !live && !details, recentKnown: details !== null, liveError, recentError, now, watchingNow: cards.filter((c) => c.live).length };
}
