import { useState, type ReactNode } from "react";
import { MdArrowForward, MdCheck, MdChevronRight, MdDownload, MdExtensionOff, MdPersonAdd, MdUpdate, MdWarningAmber } from "react-icons/md";
import { attentionAlerts, platformName, versionsByPlatform, weekOverWeek } from "../../lib/dash";
import { percent } from "../../lib/downloadStats";
import { RECENT_WATCH_WINDOW_MS, type AdminSummary } from "../../state/admin";
import type { WatchingFeed } from "../../state/watchingFeed";
import { GrowthChart } from "../components/GrowthChart";
import { HourlyGrowthChart } from "../components/HourlyGrowthChart";
import { Bar, Card, CountUp, Delta, Spark, Stat } from "./Primitives";
import type { ViewId } from "./views";
import { personName, TitleBackdrop, useSteadyCards, watchedPercent, WatchPoster, whatPart } from "./Watchers";

const ALERT_ICON: Record<string, JSX.Element> = {
  "old-versions": <MdUpdate />,
  "signup-spike": <MdPersonAdd />,
  "downloads-drop": <MdDownload />,
  "addons-empty": <MdExtensionOff />,
  "all-good": <MdCheck />,
};
/** Posters in the row; with more people than that, the last place opens the rest. */
const MOST_POSTERS = 9;
const MINUTES = RECENT_WATCH_WINDOW_MS / 60_000;

/** The overview: who is watching now, what needs attention and the numbers that matter on the first screen; how they are changing below. */
export function OverviewView({ summary, feed, onGo }: { summary: AdminSummary; feed: WatchingFeed; onGo(view: ViewId, userId?: string): void }) {
  const growth = summary.userGrowth ?? [];
  const hourly = summary.userGrowthHourly ?? [];
  const [growthView, setGrowthView] = useState<"daily" | "hourly">("daily");
  const daily = growth.map((p) => p.newUsers);
  const wow = weekOverWeek(daily);
  const plusTotal = summary.plus.monthly + summary.plus.yearly + summary.plus.lifetime;
  const online = Object.entries(summary.live?.online.byPlatform ?? {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const platforms = versionsByPlatform(summary.versions);
  const devices = platforms.reduce((n, p) => n + p.devices, 0);
  const dl = summary.downloads;
  const active = summary.activeLast7Days;

  const cards = useSteadyCards(feed.cards);
  // until the 15 minutes have been read, the live count is all there is
  const watched = feed.recentKnown ? cards.length : Math.max(cards.length, summary.live?.watching.users ?? 0);
  const shown = cards.length > MOST_POSTERS ? cards.slice(0, MOST_POSTERS - 1) : cards;
  const lead = cards.find((c) => c.title);

  return (
    <div className="dd-overview">
      <div className="dd-hero__art" aria-hidden="true">{lead ? <TitleBackdrop key={lead.title} title={lead.title} contentType={lead.contentType} /> : null}</div>

      <div className="dd-hero">
        <div className="dd-hero__say">
          {watched > 0 ? (
            <>
              <h1><b><CountUp value={watched} /></b> {watched === 1 ? "person is watching" : "people are watching"}</h1>
              <p>{feed.recentKnown ? `In the last ${MINUTES} minutes · ${feed.watchingNow} of them right now` : "Right now"}</p>
            </>
          ) : (
            <>
              <h1>{feed.loading ? "Who's watching" : "Nobody is watching"}</h1>
              <p>{feed.loading ? (feed.liveError && feed.recentError ? "Couldn't read who is watching" : "Reading who is watching…") : `In the last ${MINUTES} minutes. This fills in as soon as someone presses play.`}</p>
            </>
          )}
        </div>
        <section className="dd-attn" aria-label="Needs attention">
          <h2>Needs attention</h2>
          <ul>
            {attentionAlerts(summary).map((a) => {
              const inside = (
                <>
                  <span className="dd-alert__ic" aria-hidden="true">{ALERT_ICON[a.id] ?? <MdWarningAmber />}</span>
                  <span className="dd-alert__say"><b>{a.title}</b><small>{a.detail}</small></span>
                </>
              );
              return (
                <li key={a.id}>
                  {a.level === "ok" ? <div className="dd-alert" data-level={a.level}>{inside}</div> : (
                    <button type="button" className="dd-alert" data-level={a.level} onClick={() => onGo(a.view)}>{inside}<MdChevronRight className="dd-alert__go" aria-hidden="true" /></button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {cards.length > 0 ? (
        <ul className="dd-posters" role="list" aria-label="Who is watching">
          {shown.map((w) => {
            const pct = watchedPercent(w);
            return (
              <li key={w.userId}>
                <button
                  type="button"
                  className="dd-posterbtn"
                  title={w.title ?? undefined}
                  onClick={() => onGo("users", w.userId)}
                  aria-label={`${personName(w)}: ${[w.title ?? "title not known", whatPart(w), platformName(w.platform), pct != null ? `${Math.round(pct)}% watched` : "", w.live ? "watching now" : ""].filter(Boolean).join(", ")}`}
                >
                  <WatchPoster card={w} />
                  <b className="ellipsis">{personName(w)}</b>
                  <small className="ellipsis">{[whatPart(w), platformName(w.platform)].filter(Boolean).join(" · ")}</small>
                </button>
              </li>
            );
          })}
          {shown.length < cards.length ? (
            <li>
              <button type="button" className="dd-posterbtn" onClick={() => onGo("watching")} aria-label={`See the other ${cards.length - shown.length} people watching`}>
                <span className="dd-poster dd-poster--more"><b>+{cards.length - shown.length}</b><MdArrowForward aria-hidden="true" /></span>
                <b className="ellipsis">See everyone</b>
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}

      <div className="dd-strip">
        <Figure label="Users" value={summary.users} note={<><Delta value={summary.newLast7Days} /> this week</>} onOpen={() => onGo("users")} />
        <Figure label="Active this week" value={active} note={summary.activity ? `${summary.activity.active1d.toLocaleString()} today · ${summary.activity.active30d.toLocaleString()} in 30 days` : `${percent(active, summary.users)}% of users`} onOpen={() => onGo("users")} />
        <Figure label="ArcTV Plus" value={plusTotal} note={`${percent(plusTotal, summary.users)}% of users`} onOpen={() => onGo("users")} />
        <Figure label="Viewings · 7 days" value={summary.playback?.plays7d ?? "—"} note={summary.playback ? `by ${summary.playback.users7d.toLocaleString()} ${summary.playback.users7d === 1 ? "person" : "people"}` : "Needs the newer backend"} />
        <Figure label="Pressed Download" value={dl?.triedPeople ?? 0} note={dl && dl.triedPeople > 0 ? `${dl.startedPeople.toLocaleString()} pressed a file` : "Nobody this week"} onOpen={() => onGo("downloads")} />
      </div>

      <div className="dd-more-numbers">
        <Card className="dd-growth" title="User growth">
          {hourly.length > 0 ? (
            <div className="admin__range dd-growth__switch" role="group" aria-label="Growth by">
              <button type="button" aria-pressed={growthView === "daily"} onClick={() => setGrowthView("daily")}>Daily</button>
              <button type="button" aria-pressed={growthView === "hourly"} onClick={() => setGrowthView("hourly")}>Hourly</button>
            </div>
          ) : null}
          {growthView === "hourly" && hourly.length > 0 ? (
            <HourlyGrowthChart points={hourly} />
          ) : growth.length > 0 ? (
            <GrowthChart points={growth} />
          ) : (
            <p className="dd-sub">Growth needs the newer backend.</p>
          )}
        </Card>
        <Card className="dd-online" title="Online right now">
          {summary.live ? (
            <>
              <div className="dd-big">{summary.live.online.users.toLocaleString()}</div>
              <ul className="dd-bars">
                {online.length === 0 ? <li className="dd-sub">Nobody is online</li> : null}
                {online.map(([p, n]) => <li key={p}><span>{platformName(p)}</span><Bar percent={percent(n, online[0]![1])} /><b>{n}</b></li>)}
              </ul>
              <p className="dd-sub dd-foot">{summary.live.watching.users} of them {summary.live.watching.users === 1 ? "is" : "are"} playing something</p>
            </>
          ) : <p className="dd-sub">Live numbers need the newer backend.</p>}
        </Card>
        <Card className="dd-quarter" onOpen={() => onGo("users")}>
          <Stat label="New this week" value={summary.newLast7Days} note={<><Delta value={wow.delta} /> vs last week</>} />
          <Spark values={daily.slice(-7)} />
        </Card>
        <Card className="dd-quarter" onOpen={() => onGo("users")}>
          <Stat label="Plus by plan" value={plusTotal} note={`${percent(plusTotal, summary.users)}% of users`} />
          <ul className="dd-bars">
            {([["Monthly", summary.plus.monthly], ["Yearly", summary.plus.yearly], ["Lifetime", summary.plus.lifetime]] as const).map(([label, n]) => <li key={label}><span>{label}</span><Bar percent={percent(n, plusTotal)} /><b>{n}</b></li>)}
          </ul>
        </Card>
        <Card className="dd-quarter" title="Devices by app" onOpen={() => onGo("versions")}>
          <ul className="dd-bars">
            {platforms.map((p) => <li key={p.platform}><span>{platformName(p.platform)}</span><Bar percent={percent(p.devices, devices)} /><b>{percent(p.devices, devices)}%</b></li>)}
          </ul>
          {summary.webSystems && summary.webSystems.length > 0 ? <p className="dd-sub dd-foot">Web: {summary.webSystems.slice(0, 3).map((s) => `${s.system} ${s.users}`).join(" · ")}</p> : null}
        </Card>
        <Card className="dd-quarter" title="Download button · 7 days" onOpen={() => onGo("downloads")}>
          {dl && dl.triedPeople > 0 ? (
            <ul className="dd-bars dd-bars--long">
              {([["Pressed Download", dl.triedPeople], ["Plus popup (no Plus)", dl.popupPeople], ["File list opened", dl.openedPeople], ["Pressed a file", dl.startedPeople]] as const).map(([label, n]) => (
                <li key={label}><span>{label}</span><Bar percent={percent(n, dl.triedPeople)} /><b>{n}</b></li>
              ))}
            </ul>
          ) : <p className="dd-sub">Nobody has pressed Download this week.</p>}
          <p className="dd-sub dd-foot">People, not presses. Without Plus the popup shows; with Plus the file list opens.</p>
        </Card>
      </div>
    </div>
  );
}

/** One number of the strip; pressing it opens the view with the full picture. */
function Figure({ label, value, note, onOpen }: { label: string; value: number | string; note: ReactNode; onOpen?: () => void }) {
  const inside = (
    <>
      <span className="dd-lbl">{label}</span>
      <b className="dd-big">{typeof value === "number" ? <CountUp value={value} /> : value}</b>
      <span className="dd-sub">{note}</span>
    </>
  );
  return onOpen ? <button type="button" className="dd-figure" onClick={onOpen}>{inside}</button> : <div className="dd-figure">{inside}</div>;
}
