import { useCallback, useEffect, useMemo, useState } from "react";
import { platformColor, platformName } from "../../lib/dash";
import { formatElapsed, timeAgo } from "../../lib/format";
import { fetchRecentWatchers, fetchWatching, RECENT_WATCH_WINDOW_MS, watchCards, type AdminUserDetail, type WatchCard, type WatchingList } from "../../state/admin";
import { Spinner } from "../components/States";
import { Card } from "./Primitives";

const REFRESH_MS = 10_000;
/** The last 15 minutes come from reading each recent person's account, so they refresh less often than the live list. */
const RECENT_REFRESH_MS = 30_000;
const WINDOW_LABEL = `${RECENT_WATCH_WINDOW_MS / 60_000} minutes`;

const sxe = (w: Pick<WatchCard, "seasonNumber" | "episodeNumber">) => (w.seasonNumber != null && w.episodeNumber != null ? `S${w.seasonNumber} E${w.episodeNumber}` : null);
const progress = (w: Pick<WatchCard, "positionMs" | "durationMs">): number | null => (w.positionMs != null && w.durationMs != null && w.durationMs > 0 ? Math.min(100, Math.max(0, (w.positionMs / w.durationMs) * 100)) : null);

/**
 * People who watched something in the last 15 minutes: one card per person, with the title, how far in, which app, and when (a live dot while they are
 * saving progress right now). The recent ones are read from each recent person's saved Continue Watching and history; the live list adds who is playing this
 * second. The live list refreshes every 10 seconds, the 15 minutes every 30.
 */
export function WatchingView({ onOpenUser }: { onOpenUser(id: string): void }) {
  const [live, setLive] = useState<WatchingList | null>(null);
  const [details, setDetails] = useState<AdminUserDetail[] | null>(null);
  const [liveError, setLiveError] = useState(false);
  const [recentError, setRecentError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const loadLive = useCallback(async () => {
    try {
      setLive(await fetchWatching());
      setLiveError(false);
    } catch {
      setLiveError(true);
    }
    setNow(Date.now());
  }, []);
  const loadRecent = useCallback(async () => {
    try {
      setDetails(await fetchRecentWatchers());
      setRecentError(false);
    } catch {
      setRecentError(true);
    }
    setNow(Date.now());
  }, []);
  useEffect(() => {
    void loadLive();
    void loadRecent();
    const visible = () => document.visibilityState === "visible";
    const liveTimer = window.setInterval(() => visible() && void loadLive(), REFRESH_MS);
    const recentTimer = window.setInterval(() => visible() && void loadRecent(), RECENT_REFRESH_MS);
    return () => {
      window.clearInterval(liveTimer);
      window.clearInterval(recentTimer);
    };
  }, [loadLive, loadRecent]);

  const cards = useMemo(() => watchCards(live?.watching ?? [], details ?? [], now), [live, details, now]);

  const bothFailed = liveError && recentError && !live && !details;
  if (!live && !details) return bothFailed ? <p className="dash__error" role="alert">Couldn't load who is watching. The backend may need redeploying.</p> : <Spinner />;
  const watchingNow = cards.filter((c) => c.live).length;
  const byPlatform = new Map<string, number>();
  for (const c of cards) byPlatform.set(c.platform, (byPlatform.get(c.platform) ?? 0) + 1);

  return (
    <div className="dd-scroll">
      <div className="dd-watchhead">
        <p className="dd-sub">
          <b>{cards.length}</b> {cards.length === 1 ? "person" : "people"} watched something in the last {WINDOW_LABEL} · <b>{watchingNow}</b> {watchingNow === 1 ? "is" : "are"} watching right now · a person counts when they saved playback progress · refreshes every 10 s
        </p>
        <span className="dd-pills">
          {[...byPlatform.entries()].map(([p, n]) => (
            <span key={p} className="dd-tag"><i className="dd-swatch" style={{ background: platformColor(p) }} /> {platformName(p)} {n}</span>
          ))}
        </span>
        {liveError || recentError ? <p className="dash__error" role="alert">{recentError && !liveError ? `Couldn't read the last ${WINDOW_LABEL}. Showing who is watching right now.` : "Couldn't refresh. Showing the last numbers."}</p> : null}
      </div>
      {cards.length === 0 ? (
        <Card><p className="dd-sub dd-empty">Nobody has watched anything in the last {WINDOW_LABEL}. This fills in as soon as someone presses play.</p></Card>
      ) : (
        <ul className="dd-watch" role="list">
          {cards.map((w) => {
            const pct = progress(w);
            return (
              <li key={w.userId}>
                <button type="button" className="dd-watchcard" onClick={() => onOpenUser(w.userId)} aria-label={`Open ${w.email}`}>
                  <span className="dd-watchcard__top">
                    {w.live ? <span className="dd-live-dot" aria-hidden="true" /> : null}
                    <span className="dd-watchcard__plat" style={{ color: platformColor(w.platform) }}>{platformName(w.platform)}{w.appVersion && w.appVersion !== "web" ? ` ${w.appVersion}` : ""}</span>
                    <span className="dd-watchcard__ago">{w.live ? "watching now" : timeAgo(w.at, now)}</span>
                  </span>
                  <b className="dd-watchcard__title">{w.title ?? "Title not known"}</b>
                  <span className="dd-sub dd-watchcard__ep">{[sxe(w), w.episodeTitle].filter(Boolean).join(" · ") || (w.contentType === "MOVIE" ? "Movie" : "")}</span>
                  {pct != null ? (
                    <span className="dd-watchcard__bar" aria-label={`${Math.round(pct)}% watched`}>
                      <i style={{ width: `${pct}%` }} />
                    </span>
                  ) : null}
                  {pct != null ? <span className="dd-sub">{formatElapsed(w.positionMs!)} of {formatElapsed(w.durationMs!)}</span> : null}
                  {w.more > 0 ? <span className="dd-sub">+{w.more} more {w.more === 1 ? "title" : "titles"} in the last {WINDOW_LABEL}</span> : null}
                  <span className="dd-watchcard__who"><b className="ellipsis">{w.profileName && w.profileName !== (w.displayName ?? w.email) ? `${w.profileName} · ` : ""}{w.displayName ?? w.email}</b><i className="ellipsis">{w.email}{w.deviceName ? ` · ${w.deviceName}` : ""}</i></span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
