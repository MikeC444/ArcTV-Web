import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MdArrowBack, MdRefresh } from "react-icons/md";
import { useNavigate, useParams } from "react-router-dom";
import { routes } from "../../lib/routes";
import { ArcLogo } from "../components/Logo";
import { Spinner } from "../components/States";
import { AddonsView } from "./AddonsView";
import { CommandPalette } from "./CommandPalette";
import { CrashesView } from "./CrashesView";
import { Dock } from "./Dock";
import { DownloadsView } from "./DownloadsView";
import { OverviewView } from "./OverviewView";
import { UsersView } from "./UsersView";
import { VersionsView } from "./VersionsView";
import { WatchingView } from "./WatchingView";
import { useAgo, useSummary } from "./useSummary";
import { platformName } from "../../lib/dash";
import { platformSplit, windowLabel } from "../../state/admin";
import { useWatchingFeed } from "../../state/watchingFeed";
import { VIEWS, type ViewId } from "./views";

/** "/admin/users/<id>" → view and user; anything unknown falls back to the overview. */
export function parseAdminPath(rest: string | undefined): { view: ViewId; userId: string | null } {
  const [first, second] = (rest ?? "").split("/").filter(Boolean);
  const view = VIEWS.find((v) => v.id === first)?.id ?? "overview";
  return { view, userId: view === "users" && second ? second : null };
}

export const adminPath = (view: ViewId, userId?: string | null): string => (view === "overview" ? routes.admin : userId ? `${routes.admin}/users/${userId}` : `${routes.admin}/${view}`);

/** The developer dashboard: one view at a time, the live numbers on top and a floating bar of views at the bottom. Read-only; refreshes itself. */
export function Dashboard() {
  const params = useParams();
  const navigate = useNavigate();
  const { view, userId } = parseAdminPath(params["*"]);
  const { summary, error, updatedAt, refresh } = useSummary();
  const ago = useAgo(updatedAt);
  const [palette, setPalette] = useState(false);
  const feed = useWatchingFeed(); // the same numbers the Watching view shows, so the top bar's pill always matches it

  useEffect(() => {
    document.title = "Developer dashboard · Arc TV";
  }, []);

  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0; // every view starts at its top
  }, [view]);

  const go = useCallback((next: ViewId, id?: string | null) => navigate(adminPath(next, id)), [navigate]);

  // Ctrl/Cmd+K or "/" opens the palette; 1–9 jump between views (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA" || e.target.isContentEditable);
      if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === "/") {
          e.preventDefault();
          setPalette(true);
        } else {
          const n = Number(e.key);
          if (n >= 1 && n <= VIEWS.length) go(VIEWS[n - 1]!.id);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const live = summary?.live;
  const liveTip = useMemo(
    () => (live ? `Online: ${platformSplit(live.online.byPlatform, platformName) || "nobody"}. Used Arc TV in the last ${windowLabel(live.onlineWindowSeconds)}. Watched: saved playback progress in the last 15 minutes (${feed.recentKnown ? feed.watchingNow : live.watching.users} playing right now).` : ""),
    [live, feed.recentKnown, feed.watchingNow],
  );
  const title = VIEWS.find((v) => v.id === view)!.label;

  return (
    <div className="dash" data-view={view}>
      <div className="dash__scroll" ref={scroller}>
        <header className="dash__top">
          <button type="button" className="dd-iconbtn" onClick={() => navigate(routes.home)} aria-label="Back to Arc TV" title="Back to Arc TV"><MdArrowBack /></button>
          <span className="dash__logo"><ArcLogo size={26} /></span>
          <span className="dash__sp" />
          <span className="dash__upd">{ago}</span>
          <button type="button" className="dd-iconbtn" onClick={() => void refresh()} aria-label="Refresh" title="Refresh"><MdRefresh /></button>
          {live ? (
            <div className="dash__live" title={liveTip}>
              <button type="button" className="dd-pill" onClick={() => go("users")} title="See every account"><span className="dd-dot" /><b>{live.online.users}</b> online</button>
              {view === "overview" ? null : (
                <button type="button" className="dd-pill" onClick={() => go("watching")} title="See who watched in the last 15 minutes"><b>{feed.recentKnown ? feed.cards.length : live.watching.users}</b> {feed.recentKnown ? "watched · 15 min" : "watching"}</button>
              )}
            </div>
          ) : null}
        </header>
        {error ? <p className="dash__error" role="alert">{error}</p> : null}
        <main className="dash__body" id="main" tabIndex={-1}>
          {view === "overview" || view === "users" ? null : <h1 className="dash__title">{title}</h1>}
          {!summary && !error ? <Spinner /> : null}
          {summary && view === "overview" ? <OverviewView summary={summary} feed={feed} onGo={go} /> : null}
          {view === "watching" ? <WatchingView onOpenUser={(id) => go("users", id)} /> : null}
          {view === "users" ? <UsersView summary={summary} userId={userId} onOpen={(id) => go("users", id)} onClose={() => go("users")} /> : null}
          {summary && view === "downloads" ? <DownloadsView summary={summary} onOpenUser={(id) => go("users", id)} /> : null}
          {summary && view === "addons" ? <AddonsView summary={summary} /> : null}
          {summary && view === "versions" ? <VersionsView summary={summary} onFilterUsers={(f) => navigate(`${routes.admin}/users?${f.startsWith("webSystem:") ? `webSystem=${encodeURIComponent(f.slice(10))}` : `device=${encodeURIComponent(f)}`}`)} /> : null}
          {view === "crashes" ? <CrashesView onOpenUser={(id) => go("users", id)} /> : null}
        </main>
      </div>
      <Dock view={view} onGo={(v) => go(v)} onSearch={() => setPalette(true)} />
      {palette ? <CommandPalette onClose={() => setPalette(false)} onGo={go} /> : null}
    </div>
  );
}
