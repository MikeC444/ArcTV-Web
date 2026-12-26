import { useMemo, useState } from "react";
import { MdArrowBack, MdBolt, MdCheck, MdCheckCircle, MdExtension, MdHelpOutline, MdHourglassTop, MdMenuBook, MdPlayArrow, MdRefresh, MdSearchOff, MdStar, MdWarningAmber } from "react-icons/md";
import { useNavigate } from "react-router-dom";
import { DEBRID_NAMES, deviceVerdict, getDeviceCaps, type DeviceCaps } from "../../domain/deviceSupport";
import type { Content, ResolutionTier, Stream } from "../../domain/types";
import { formatRuntime } from "../../lib/format";
import { routes } from "../../lib/routes";
import type { SourcesState } from "../../state/sourcesData";
import { ArcButton, IconButton } from "./Buttons";
import { Shimmer } from "./Skeletons";
import { SlideTabs } from "./SlideTabs";
import { AddonResults, DeviceSupport, groupByQuality, noSourcesHint, playsHere, sortStreams, SourcesHelp, type QualityGroup, type SourceSort } from "./SourceParts";
import { Spinner } from "./States";
import { Surface } from "./Surface";

const QUALITY: Record<ResolutionTier, { name: string; about: string }> = {
  UHD_4K: { name: "4K", about: "Sharpest picture" },
  FHD_1080P: { name: "1080p", about: "Full HD picture" },
  HD_720P: { name: "720p", about: "Lighter on your internet" },
  OTHER: { name: "Other", about: "Lower or unknown quality" },
};
const SORTS: Array<{ id: SourceSort; label: string }> = [
  { id: "SIZE", label: "Biggest" },
  { id: "QUALITY", label: "Best here" },
  { id: "SEEDERS", label: "Most seeders" },
];

interface SourcesWideProps {
  state: Extract<SourcesState, { kind: "loaded" }>;
  season: number | null;
  episode: number | null;
  smartNote: string | null;
  onBack(): void;
  onSelect(stream: Stream): void;
  onManage(): void;
  onRetry(): void;
}

/** The modern sources page: a tile for each picture quality that plays the best source in it, and under them every version in the chosen quality. */
export function SourcesWide({ state, season, episode, smartNote, onBack, onSelect, onManage, onRetry }: SourcesWideProps) {
  const navigate = useNavigate();
  const caps = useMemo(() => getDeviceCaps(), []);
  const [picked, setPicked] = useState<ResolutionTier | null>(null);
  const [sort, setSort] = useState<SourceSort>("SIZE");
  const [onlyPlayable, setOnlyPlayable] = useState(true); // most sources are files a browser can't open; one press shows them
  const [showHelp, setShowHelp] = useState(false);
  const { content, streams, recommendedId, searchingMore, addons } = state;
  const groups = useMemo(() => groupByQuality(streams, recommendedId, caps), [streams, recommendedId, caps]);
  // until one is pressed, the chosen quality is the recommended source's, also when a better one arrives
  const group = groups.find((g) => g.tier === picked) ?? groups.find((g) => g.best.id === recommendedId) ?? groups[0];
  const rows = useMemo(() => {
    if (!group) return [];
    const others = sortStreams(group.streams, sort, caps).filter((s) => s.id !== group.best.id);
    return [group.best, ...others];
  }, [group, sort, caps]);
  // what plays here, with the best on top — the choice is only offered in a quality that has both kinds
  const playable = rows.filter((s) => s.id === group?.best.id || playsHere(s, caps));
  const mixed = playable.length < rows.length && playable.some((s) => playsHere(s, caps));
  const shown = mixed && onlyPlayable ? playable : rows;
  const hidden = rows.length - shown.length;
  const failed = addons.some((a) => a.lookup.kind === "failed");

  return (
    <div className="srcpage">
      <Backdrop content={content} />
      <BackButton onBack={onBack} />
      <Heading content={content} season={season} episode={episode} text={group || searchingMore ? "How do you want to watch?" : "No sources found"} />
      {smartNote ? <p className="srcpage__status" role="status"><MdBolt aria-hidden="true" /> {smartNote}</p> : null}
      {searchingMore ? <p className="srcpage__status" role="status"><Spinner small /> {groups.length ? "Looking for more sources…" : "Asking your addons for this title…"}</p> : null}

      {group ? (
        <>
          <div className="qtiles" role="group" aria-label="Picture quality">
            {groups.map((g) => (
              <QualityTile key={g.tier} group={g} caps={caps} chosen={g.tier === group.tier} recommended={g.best.id === recommendedId} onChoose={() => setPicked(g.tier)} onPlay={() => onSelect(g.best)} />
            ))}
          </div>
          <div className="srcpage__bar">
            <h2>All {group.tier === "OTHER" ? "other" : QUALITY[group.tier].name} versions</h2>
            {mixed ? (
              <button type="button" className="srcpage__only" aria-pressed={onlyPlayable} onClick={() => setOnlyPlayable((v) => !v)}>
                {onlyPlayable ? <MdCheck aria-hidden="true" /> : null}Plays here only
              </button>
            ) : null}
            {rows.length > 1 ? <SlideTabs label="Sort by" options={SORTS} value={sort} onChange={setSort} className="stabs--sort" /> : null}
          </div>
          <ul className="srows">
            {shown.map((stream) => (
              <SourceLine key={stream.id} stream={stream} caps={caps} best={stream.id === recommendedId} onPlay={() => onSelect(stream)} />
            ))}
          </ul>
          {hidden > 0 ? (
            <p className="srcpage__hidden">
              {hidden} more {hidden === 1 ? "version" : "versions"} may not play well here. <button type="button" className="linkbtn" onClick={() => setOnlyPlayable(false)}>Show {hidden === 1 ? "it" : "them"}</button>
            </p>
          ) : null}
        </>
      ) : searchingMore ? (
        <TileShimmers />
      ) : (
        <div className="srcpage__empty">
          <MdSearchOff size={44} aria-hidden="true" />
          <p>{noSourcesHint(addons)}</p>
          <AddonResults rows={addons} open />
          <div className="srcpage__actions">
            {failed ? <ArcButton text="Try Again" icon={<MdRefresh />} variant="white" onClick={onRetry} /> : null}
            <ArcButton text="Manage Addons" icon={<MdExtension />} onClick={onManage} />
            <ArcButton text="Step-by-step guide to setting up your sources" icon={<MdMenuBook />} onClick={() => navigate(routes.debridGuide)} />
          </div>
        </div>
      )}

      <footer className="srcpage__foot">
        {group ? (
          <>
            <AddonResults rows={addons} open={failed} />
            <DeviceSupport caps={caps} streams={streams} />
          </>
        ) : null}
        <button type="button" className="srcpage__help" onClick={() => setShowHelp(true)}><MdHelpOutline aria-hidden="true" /> How sources work</button>
        {group && failed && !searchingMore ? <button type="button" className="srcpage__help" onClick={onRetry}><MdRefresh aria-hidden="true" /> Try again</button> : null}
      </footer>
      {showHelp ? <SourcesHelp onClose={() => setShowHelp(false)} /> : null}
    </div>
  );
}

/** While the title itself loads. */
export function SourcesWideShell({ onBack }: { onBack(): void }) {
  return (
    <div className="srcpage" aria-busy="true">
      <BackButton onBack={onBack} />
      <div className="srcpage__head">
        <div className="srcpage__logo" />
        <h1>How do you want to watch?</h1>
      </div>
      <TileShimmers />
    </div>
  );
}

const TileShimmers = () => (
  <div className="qtiles" aria-hidden="true">
    {[0, 1, 2].map((i) => <div key={i} className="qtile"><Shimmer height="100%" radius="inherit" /></div>)}
  </div>
);

const BackButton = ({ onBack }: { onBack(): void }) => <IconButton className="srcpage__back" icon={<MdArrowBack />} label="Back" borderColor="#fff" clickSound="back" onClick={onBack} />;

function Backdrop({ content }: { content: Content }) {
  const src = content.backdropUrl ?? content.posterUrl;
  return <div className="srcpage__bg" aria-hidden="true">{src ? <img src={src} alt="" referrerPolicy="no-referrer" /> : null}</div>;
}

function Heading({ content, season, episode, text }: { content: Content; season: number | null; episode: number | null; text: string }) {
  const [noLogo, setNoLogo] = useState(false);
  const title = season === null || episode === null ? null : content.seasons.find((s) => s.seasonNumber === season)?.episodes.find((e) => e.episodeNumber === episode)?.title;
  const about = season !== null && episode !== null ? [`S${season} E${episode}`, title] : [content.year, content.runtimeMinutes ? formatRuntime(content.runtimeMinutes) : null];
  return (
    <div className="srcpage__head">
      {content.logoUrl && !noLogo ? <img className="srcpage__logo" src={content.logoUrl} alt={content.title} referrerPolicy="no-referrer" onError={() => setNoLogo(true)} /> : <p className="srcpage__title">{content.title}</p>}
      <h1>{text}</h1>
      <p className="srcpage__about">{about.filter(Boolean).join("  ·  ")}</p>
    </div>
  );
}

const TONE = { yes: "ok", unknown: "warn", audio: "warn", no: "bad" } as const;

function Verdict({ stream, caps, detail }: { stream: Stream; caps: DeviceCaps; detail?: boolean }) {
  const verdict = deviceVerdict(stream, caps);
  return (
    <span className="sflag" data-tone={TONE[verdict.level]} title={verdict.reason}>
      {verdict.level === "yes" ? <MdCheckCircle aria-hidden="true" /> : <MdWarningAmber aria-hidden="true" />}
      <span>{verdict.label}{detail && verdict.detail ? ` — ${verdict.detail}` : ""}</span>
    </span>
  );
}

/** Pressing the tile lists its versions; its play button starts the best one. */
function QualityTile({ group, caps, chosen, recommended, onChoose, onPlay }: { group: QualityGroup; caps: DeviceCaps; chosen: boolean; recommended: boolean; onChoose(): void; onPlay(): void }) {
  const { name, about } = QUALITY[group.tier];
  const count = group.streams.length;
  return (
    <div className="qtile" data-chosen={chosen || undefined}>
      <button type="button" className="qtile__face" aria-pressed={chosen} onClick={onChoose}>
        <span className="qtile__name">{name}</span>
        <span className="qtile__about">{recommended ? <><MdStar aria-hidden="true" /> Best for this device</> : about}</span>
        <span className="qtile__count">{count} {count === 1 ? "version" : "versions"}</span>
        <Verdict stream={group.best} caps={caps} />
      </button>
      <IconButton className="qtile__play" icon={<MdPlayArrow />} label={`Play the best ${group.tier === "OTHER" ? "other" : name} version`} borderColor="#fff" onClick={onPlay} dataAttrs={{ autofocus: chosen || undefined }} />
    </div>
  );
}

function SourceLine({ stream, caps, best, onPlay }: { stream: Stream; caps: DeviceCaps; best: boolean; onPlay(): void }) {
  const service = stream.debrid ? DEBRID_NAMES[stream.debrid.service] ?? stream.debrid.service : "";
  const small = [stream.releaseTitle, stream.seedersLabel ? `${stream.seedersLabel} seeders` : null].filter(Boolean).join("  ·  ");
  return (
    <li>
      <Surface className="srow" borderColor="#fff" onClick={onPlay} dataAttrs={{ best: best || undefined }}>
        <span className="srow__main">
          <span className="srow__name">
            {best ? <MdStar aria-label="Recommended" /> : null}
            <span className="ellipsis">{[stream.sourceTag ?? stream.qualityBadge, stream.sizeLabel].filter(Boolean).join("  ·  ")}</span>
          </span>
          <span className="srow__tech ellipsis">{[stream.codec, stream.audioTag].filter(Boolean).join("  ·  ")}</span>
          <span className="srow__flags">
            <Verdict stream={stream} caps={caps} detail />
            {stream.debrid ? (
              <span className="sflag" data-tone={stream.debrid.cached ? undefined : "warn"} title={stream.debrid.cached ? `Already stored at ${service}.` : `${service} still has to fetch this file.`}>
                {stream.debrid.cached ? <MdBolt aria-hidden="true" /> : <MdHourglassTop aria-hidden="true" />}
                <span>{stream.debrid.cached ? "Starts straight away" : "May take minutes to start"}</span>
              </span>
            ) : null}
          </span>
          <span className="srow__from ellipsis">{stream.providerLabel}</span>
          <span className="srow__file ellipsis" title={stream.releaseTitle}>{small}</span>
        </span>
        <MdPlayArrow className="srow__play" aria-hidden="true" />
      </Surface>
    </li>
  );
}
