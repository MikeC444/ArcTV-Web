import { platformName } from "../../lib/dash";
import { formatElapsed, timeAgo } from "../../lib/format";
import { RECENT_WATCH_WINDOW_MS } from "../../state/admin";
import { useWatchingFeed } from "../../state/watchingFeed";
import { Spinner } from "../components/States";
import { appName, personName, TitleBackdrop, useSteadyCards, watchedPercent, whatPart } from "./Watchers";

const WINDOW_LABEL = `${RECENT_WATCH_WINDOW_MS / 60_000} minutes`;

/**
 * People who watched something in the last 15 minutes: one picture per person, with the title, how far in, which app, and when (a live mark while they are
 * saving progress right now). The numbers come from `useWatchingFeed`, which the Overview and the top bar's "watched" pill share.
 */
export function WatchingView({ onOpenUser }: { onOpenUser(id: string): void }) {
  const { cards: latest, loading, liveError, recentError, now, watchingNow } = useWatchingFeed();
  const cards = useSteadyCards(latest);
  if (loading) return liveError && recentError ? <p className="dash__error" role="alert">Couldn't load who is watching. The backend may need redeploying.</p> : <Spinner />;
  const byPlatform = new Map<string, number>();
  for (const c of cards) byPlatform.set(c.platform, (byPlatform.get(c.platform) ?? 0) + 1);

  return (
    <div className="dd-view">
      <div className="dd-watchhead">
        <p className="dd-sub">
          <b>{cards.length}</b> {cards.length === 1 ? "person" : "people"} watched something in the last {WINDOW_LABEL} · <b>{watchingNow}</b> {watchingNow === 1 ? "is" : "are"} watching right now
        </p>
        <span className="dd-pills">
          {[...byPlatform.entries()].sort((a, b) => b[1] - a[1]).map(([p, n]) => <span key={p} className="dd-tag">{platformName(p)} {n}</span>)}
        </span>
        {liveError || recentError ? <p className="dash__error" role="alert">{recentError && !liveError ? `Couldn't read the last ${WINDOW_LABEL}. Showing who is watching right now.` : "Couldn't refresh. Showing the last numbers."}</p> : null}
      </div>
      {cards.length === 0 ? (
        <p className="dd-sub dd-empty">Nobody has watched anything in the last {WINDOW_LABEL}. This fills in as soon as someone presses play.</p>
      ) : (
        <ul className="dd-watch" role="list">
          {cards.map((w) => {
            const pct = watchedPercent(w);
            const name = personName(w);
            return (
              <li key={w.userId}>
                <button type="button" className="dd-watchcard" onClick={() => onOpenUser(w.userId)} aria-label={`Open ${w.email}`}>
                  <span className="dd-watchcard__pic">
                    <TitleBackdrop title={w.title} contentType={w.contentType} />
                    {w.live ? <span className="dd-livetag"><i className="dd-dot" />Live</span> : <span className="dd-livetag">{timeAgo(w.at, now)}</span>}
                    <span className="dd-watchcard__say">
                      <b className="dd-watchcard__title">{w.title ?? "Title not known"}</b>
                      <span className="dd-watchcard__ep ellipsis">{[whatPart(w), w.episodeTitle].filter(Boolean).join(" · ")}</span>
                      {pct != null ? <span className="dd-prog" role="img" aria-label={`${Math.round(pct)}% watched`}><i style={{ width: `${pct}%` }} /></span> : null}
                    </span>
                  </span>
                  <span className="dd-watchcard__who">
                    <b className="ellipsis">{w.profileName && !name.startsWith(w.profileName) ? `${w.profileName} · ` : ""}{name}</b>
                    <span>{appName(w)}</span>
                  </span>
                  <span className="dd-sub ellipsis">
                    {[pct != null ? `${formatElapsed(w.positionMs!)} of ${formatElapsed(w.durationMs!)}` : "", w.deviceName, w.more > 0 ? `+${w.more} more ${w.more === 1 ? "title" : "titles"}` : ""].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
