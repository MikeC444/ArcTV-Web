import type { AddonCapabilities } from "../lib/addonCapabilities";
import type { DownloadDetail, DownloadSummary } from "../lib/downloadStats";
import type { PlaybackSummary } from "../lib/playbackHealth";
import type { WebSystem } from "../lib/webSystems";
import { api } from "../lib/api";
import type { GrowthPoint, HourlyPoint } from "../lib/growth";

/** What the developer panel reads (GET /api/admin/*, read-only; the backend only answers accounts flagged is_admin). */
export interface AdminDevice {
  name: string;
  platform: string;
  appVersion: string | null;
  lastSeenAt: string | null;
}
/** People using ArcTV right now: distinct accounts, in total and per platform. */
export interface LiveCount {
  users: number;
  byPlatform: Record<string, number>;
}
export interface LiveSummary {
  online: LiveCount;
  watching: LiveCount;
  onlineWindowSeconds: number;
  watchingWindowSeconds: number;
}
/** "Fire TV 2 · Web 1" for a platform split, biggest first; empty when nobody. */
export const platformSplit = (byPlatform: Record<string, number>, name: (platform: string) => string): string =>
  Object.entries(byPlatform)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([platform, n]) => `${name(platform)} ${n}`)
    .join(" · ");
/** "5 minutes", "45 seconds". */
export const windowLabel = (seconds: number): string => (seconds >= 120 && seconds % 60 === 0 ? `${seconds / 60} minutes` : seconds === 60 ? "1 minute" : `${seconds} seconds`);

export interface AdminSummary {
  users: number;
  newLast7Days: number;
  activeLast7Days: number;
  plus: { monthly: number; yearly: number; lifetime: number };
  versions: Array<{ version: string; platform: string; devices: number }>;
  /** Absent from a backend that predates it. */
  externalPlayer?: ExternalPlayerSummary;
  /** Absent from a backend that predates it. */
  live?: LiveSummary;
  /** One point per day (UTC) for the last 180 days. Absent from a backend that predates it, and then the graph is left out. */
  userGrowth?: GrowthPoint[];
  /** One point per hour (UTC) for the last 72 hours. Absent from a backend that predates it, and then the Hourly switch is left out. */
  userGrowthHourly?: HourlyPoint[];
  /** Web users per operating system. Absent from a backend that predates it, and then the card is left out. */
  webSystems?: WebSystem[];
  /** How viewings of the last 7 days ended. Absent from a backend that predates it, and then the card is left out. */
  playback?: PlaybackSummary;
  /** Web Download use in the last 7 days. Absent from a backend that predates it, and then the card is left out. */
  downloads?: DownloadSummary;
  /** How the web app's Mac and Windows app popups did in the last 7 days. Absent from a backend that predates it, and then the view says so. */
  /** Accounts that used ArcTV in the last day / 30 days (the 7-day count is `activeLast7Days`). Absent from a backend that predates it. */
  activity?: { active1d: number; active30d: number };
  /** What people have installed, across every account. Absent from a backend that predates it, and then the Addons view says so. */
  addons?: AddonsSummary;
}
export interface AddonsSummary {
  /** People with at least one addon / with a debrid service configured. */
  usersWithAddons: number;
  usersWithDebrid: number;
  /** People with an addon whose catalogues the apps ignore or whose title ids may not open. */
  flaggedUsers: number;
  /** The most-installed addon sites, with how many people have each and what its manifests say, most people first. */
  hosts: Array<{ host: string; users: number; name: string | null; ignoredTypes: string[]; otherIdPrefixes: string[] }>;
  debrid: Array<{ service: string; users: number }>;
}
export interface ExternalPlayerEvent {
  title: string | null;
  releaseTitle: string | null;
  resolution: string | null;
  codec: string | null;
  trigger: string | null;
  outcome: string;
  engine: string | null;
  errorMessage: string | null;
  appVersion: string | null;
  createdAt: string;
  email: string;
}
export interface ExternalPlayerSummary {
  opens7d: number;
  vlc7d: number;
  users7d: number;
  afterError7d: number;
  fromButton7d: number;
  noPlayer7d: number;
  opensTotal: number;
  recent: ExternalPlayerEvent[];
}
export interface AdminUserRow {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: string;
  isAdmin: boolean;
  plan: "monthly" | "yearly" | "lifetime" | null;
  plusUntil: string | null;
  cancelling: boolean;
  profiles: number;
  addons: number;
  continueWatching: number;
  lastSeenAt: string | null;
  devices: AdminDevice[];
}
export interface AdminUserList {
  total: number;
  users: AdminUserRow[];
}
export interface AdminUserDetail {
  user: AdminUserRow & { plusStatus: string | null; hasStripeSubscription: boolean };
  profiles: Array<{ id: string; name: string; kind: string; avatar: string; isDefault: boolean; hasPin: boolean; createdAt: string }>;
  devices: Array<AdminDevice & { createdAt: string; revokedAt: string | null }>;
  addons: Array<{ profileId: string; name: string; addonId: string; host: string; configured: boolean; debrid: string | null; enabled: boolean; installedAt: string; updatedAt: string; /** Absent from a backend that predates it. */ capabilities?: AddonCapabilities }>;
  continueWatching: Array<{ profileId: string; title: string; contentType: string; seasonNumber: number | null; episodeNumber: number | null; episodeTitle: string | null; positionMs: number; durationMs: number; lastWatchedAt: string }>;
  history: Array<{ profileId: string; title: string; contentType: string; seasonNumber: number | null; episodeNumber: number | null; positionMs: number; durationMs: number; completed: boolean; watchedAt: string }>;
  myListCount: number;
}

export interface WatchingNow {
  deviceId: string;
  userId: string;
  email: string;
  displayName: string | null;
  platform: string;
  deviceName: string;
  appVersion: string | null;
  lastProgressAt: string;
  title: string | null;
  contentType: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  episodeTitle: string | null;
  profileName: string | null;
  positionMs: number | null;
  durationMs: number | null;
}
export interface WatchingList {
  windowSeconds: number;
  watching: WatchingNow[];
}

/** Crashes reported by the apps (the TV app sends them on its next start), grouped by where they happened, plus the latest reports. */
export interface CrashGroup {
  signature: string;
  kind: string;
  exception: string | null;
  count: number;
  people: number;
  firstAt: string;
  lastAt: string;
  versions: string[];
  devices: string[];
}
export interface CrashReport {
  id: string;
  signature: string;
  kind: string;
  exception: string | null;
  stackTrace: string;
  platform: string;
  appVersion: string;
  deviceModel: string | null;
  osVersion: string | null;
  happenedAt: string;
  createdAt: string;
  userId: string | null;
  email: string | null;
}
export interface CrashDetail {
  groups: CrashGroup[];
  recent: CrashReport[];
}

export const fetchAdminSummary = () => api<AdminSummary>("/admin/summary");
export const fetchWatching = () => api<WatchingList>("/admin/watching");
export const fetchDownloadDetail = () => api<DownloadDetail>("/admin/downloads");
export const fetchCrashes = () => api<CrashDetail>("/admin/crashes?limit=100");
/** The user list filters; an empty value means "no filter". `device` is "<platform>|<app version>". */
export interface AdminFilters {
  q: string;
  plan: "" | "free" | "monthly" | "yearly" | "lifetime";
  device: string;
  /** A system the person uses the website on ("Android", "iOS", "macOS"...). */
  webSystem: string;
  addons: "" | "with" | "none";
  watching: "" | "with" | "none";
  seen: "" | "1h" | "24h" | "7d" | "30d" | "older" | "never";
}
export const NO_FILTERS: AdminFilters = { q: "", plan: "", device: "", webSystem: "", addons: "", watching: "", seen: "" };
export const filtersActive = (f: AdminFilters): boolean => (Object.keys(NO_FILTERS) as Array<keyof AdminFilters>).some((k) => f[k] !== "");
export const adminUsersQuery = (f: AdminFilters, limit: number, offset: number): string => {
  const params = new URLSearchParams();
  for (const k of Object.keys(NO_FILTERS) as Array<keyof AdminFilters>) if (f[k]) params.set(k, f[k]);
  params.set("limit", String(limit));
  params.set("offset", String(offset));
  return params.toString();
};
export const fetchAdminUsers = (f: AdminFilters, limit: number, offset = 0) => api<AdminUserList>(`/admin/users?${adminUsersQuery(f, limit, offset)}`);
export const fetchAdminUser = (id: string) => api<AdminUserDetail>(`/admin/users/${encodeURIComponent(id)}`);

/** How far back the Watching view looks: anyone who saved playback progress in this long counts. */
export const RECENT_WATCH_WINDOW_MS = 15 * 60_000;
const SEEN_WINDOW_FILTER: AdminFilters = { ...NO_FILTERS, seen: "1h" };
const MAX_RECENT_USERS = 100;
const DETAIL_PARALLEL = 6;

/** One person's account details for everyone who used Arc TV in the last hour, to find who watched in the last 15 minutes (the live list only reaches back about a minute). Skips a person it can't read. */
export async function fetchRecentWatchers(): Promise<AdminUserDetail[]> {
  const { users } = await fetchAdminUsers(SEEN_WINDOW_FILTER, MAX_RECENT_USERS);
  const out: AdminUserDetail[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(DETAIL_PARALLEL, users.length) }, async () => {
      while (next < users.length) {
        const user = users[next++]!;
        try {
          out.push(await fetchAdminUser(user.id));
        } catch {
          /* one unreadable account must not hide everyone else */
        }
      }
    }),
  );
  return out;
}

/** What the Watching view shows for one person: their latest title in the window, on which device, and whether it is playing right now. */
export interface WatchCard {
  userId: string;
  email: string;
  displayName: string | null;
  profileName: string | null;
  platform: string;
  appVersion: string | null;
  deviceName: string;
  title: string | null;
  contentType: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  episodeTitle: string | null;
  positionMs: number | null;
  durationMs: number | null;
  /** When playback progress was last saved. */
  at: string;
  /** Saving progress right now (it is in the live list). */
  live: boolean;
  /** Other titles the same person watched in the window. */
  more: number;
}

interface WatchEvent {
  profileId: string;
  title: string;
  contentType: string;
  seasonNumber: number | null;
  episodeNumber: number | null;
  episodeTitle: string | null;
  positionMs: number;
  durationMs: number;
  at: string;
}

/** The distinct titles one person watched inside the window, newest first (Continue Watching and history together; a row that never got anywhere does not count). */
function watchEvents(detail: AdminUserDetail, now: number, windowMs: number): WatchEvent[] {
  const events: WatchEvent[] = [
    ...detail.continueWatching.map((c) => ({ profileId: c.profileId, title: c.title, contentType: c.contentType, seasonNumber: c.seasonNumber, episodeNumber: c.episodeNumber, episodeTitle: c.episodeTitle, positionMs: c.positionMs, durationMs: c.durationMs, at: c.lastWatchedAt })),
    ...detail.history.filter((h) => h.positionMs > 0 || h.completed).map((h) => ({ profileId: h.profileId, title: h.title, contentType: h.contentType, seasonNumber: h.seasonNumber, episodeNumber: h.episodeNumber, episodeTitle: null, positionMs: h.positionMs, durationMs: h.durationMs, at: h.watchedAt })),
  ].filter((e) => {
    const t = Date.parse(e.at);
    return !Number.isNaN(t) && now - t <= windowMs && t - now < 60_000;
  });
  events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const seen = new Set<string>();
  return events.filter((e) => {
    const key = `${e.profileId}|${e.title}|${e.seasonNumber}|${e.episodeNumber}`;
    return !seen.has(key) && (seen.add(key), true);
  });
}

/**
 * The Watching view's cards: everyone who watched something in the last `windowMs`, from their saved Continue Watching and history, with whoever is saving
 * progress right now (the live list) shown as live and with its fresher title, position and device. Newest first; one card per person.
 */
export function watchCards(live: readonly WatchingNow[], details: readonly AdminUserDetail[], now: number = Date.now(), windowMs: number = RECENT_WATCH_WINDOW_MS): WatchCard[] {
  const liveBy = new Map<string, WatchingNow>();
  for (const w of live) {
    const prior = liveBy.get(w.userId);
    if (!prior || Date.parse(w.lastProgressAt) > Date.parse(prior.lastProgressAt)) liveBy.set(w.userId, w);
  }
  const cards = new Map<string, WatchCard>();
  for (const detail of details) {
    const events = watchEvents(detail, now, windowMs);
    const latest = events[0];
    if (!latest) continue;
    const device = [...detail.devices].sort((a, b) => Date.parse(b.lastSeenAt ?? "") - Date.parse(a.lastSeenAt ?? "") || 0)[0];
    cards.set(detail.user.id, {
      userId: detail.user.id,
      email: detail.user.email,
      displayName: detail.user.displayName,
      profileName: detail.profiles.find((p) => p.id === latest.profileId)?.name ?? null,
      platform: device?.platform ?? "unknown",
      appVersion: device?.appVersion ?? null,
      deviceName: device?.name ?? "",
      title: latest.title,
      contentType: latest.contentType,
      seasonNumber: latest.seasonNumber,
      episodeNumber: latest.episodeNumber,
      episodeTitle: latest.episodeTitle,
      positionMs: latest.positionMs,
      durationMs: latest.durationMs,
      at: latest.at,
      live: false,
      more: events.length - 1,
    });
  }
  for (const w of liveBy.values()) {
    const base = cards.get(w.userId);
    const fresh: WatchCard = {
      userId: w.userId,
      email: w.email,
      displayName: w.displayName,
      profileName: w.profileName ?? base?.profileName ?? null,
      platform: w.platform,
      appVersion: w.appVersion,
      deviceName: w.deviceName,
      title: w.title ?? base?.title ?? null,
      contentType: w.contentType ?? base?.contentType ?? null,
      seasonNumber: w.title ? w.seasonNumber : (base?.seasonNumber ?? null),
      episodeNumber: w.title ? w.episodeNumber : (base?.episodeNumber ?? null),
      episodeTitle: w.title ? w.episodeTitle : (base?.episodeTitle ?? null),
      positionMs: w.title ? w.positionMs : (base?.positionMs ?? null),
      durationMs: w.title ? w.durationMs : (base?.durationMs ?? null),
      at: w.lastProgressAt,
      live: true,
      more: base?.more ?? 0,
    };
    cards.set(w.userId, fresh);
  }
  return [...cards.values()].sort((a, b) => Number(b.live) - Number(a.live) || Date.parse(b.at) - Date.parse(a.at));
}

/** The newest version number among devices, comparing dotted numbers ("0.1.10" is newer than "0.1.9"); non-numeric ones (web, unknown) never count. */
export function newestVersion(versions: string[]): string | null {
  const parse = (v: string) => (/^\d+(\.\d+)*$/.test(v) ? v.split(".").map(Number) : null);
  const compare = (a: number[], b: number[]) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const d = (a[i] ?? 0) - (b[i] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  };
  let best: string | null = null;
  let bestParts: number[] | null = null;
  for (const v of versions) {
    const parts = parse(v);
    if (parts && (!bestParts || compare(parts, bestParts) > 0)) {
      best = v;
      bestParts = parts;
    }
  }
  return best;
}
