import { useEffect } from "react";
import { MdCheckCircle } from "react-icons/md";
import { describeCaps, deviceVerdict, hasSoundHere, isWebFormat, startRank, type DeviceCaps } from "../../domain/deviceSupport";
import { RESOLUTION_ORDER, resolutionOrdinal, type ResolutionTier, type Stream } from "../../domain/types";
import type { AddonLookupRow } from "../../state/sourcesData";
import { ArcButton } from "./Buttons";

/** What the original (Sources.tsx) and the modern (SourcesWide.tsx) sources page share. */
export type SourceSort = "QUALITY" | "SEEDERS" | "SIZE";
export const SORTS: Array<{ id: SourceSort; label: string }> = [
  { id: "QUALITY", label: "Quality" },
  { id: "SEEDERS", label: "Seeders" },
  { id: "SIZE", label: "Size" },
];

/**
 * The rows of Select a Source: the recommended source first — always, whatever is filtered out and however the rest is sorted —
 * then the filtered sources in the chosen order. `rest` is everything after the recommended row.
 */
export function orderSources(all: Stream[], filtered: Stream[], recommendedId: string | null, sort: SourceSort, caps?: DeviceCaps): { list: Stream[]; rest: Stream[] } {
  const recommended = recommendedId ? all.find((s) => s.id === recommendedId) ?? null : null;
  const rest = sortStreams(filtered, sort, caps).filter((s) => s.id !== recommended?.id);
  return { list: recommended ? [recommended, ...rest] : rest, rest };
}

/** "Quality" puts what this device can play first (then best resolution, then seeders); Seeders / Size are exactly what they say. */
export function sortStreams(streams: Stream[], sort: SourceSort, caps?: DeviceCaps): Stream[] {
  const copy = streams.slice();
  if (sort === "QUALITY") {
    const rank = new Map(copy.map((stream) => [stream.id, startRank(stream, caps)]));
    return copy.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0) || resolutionOrdinal(a.resolutionTier) - resolutionOrdinal(b.resolutionTier) || (b.seeders ?? -1) - (a.seeders ?? -1));
  }
  if (sort === "SEEDERS") return copy.sort((a, b) => (b.seeders ?? -1) - (a.seeders ?? -1));
  return copy.sort((a, b) => (b.sizeBytes ?? -1) - (a.sizeBytes ?? -1));
}

/** Everything there is in one picture quality, and the one of them to play. */
export interface QualityGroup {
  tier: ResolutionTier;
  best: Stream;
  streams: Stream[];
}

/** The qualities there are sources in, sharpest first. The best of each is the recommended source, or else the one most likely to just start here. */
export function groupByQuality(streams: Stream[], recommendedId: string | null, caps?: DeviceCaps): QualityGroup[] {
  return RESOLUTION_ORDER.flatMap((tier) => {
    const own = streams.filter((s) => s.resolutionTier === tier);
    const best = own.find((s) => s.id === recommendedId) ?? sortStreams(own, "QUALITY", caps)[0];
    return best ? [{ tier, best, streams: own }] : [];
  });
}

/** A format browsers play, with sound, as far as its name says. */
export const playsHere = (stream: Stream, caps: DeviceCaps): boolean => isWebFormat(stream) && hasSoundHere(stream, caps) && ["yes", "unknown"].includes(deviceVerdict(stream, caps).level);

export function SourcesHelp({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="How sources work" data-spatial-trap="true" style={{ flexDirection: "column", maxWidth: 560 }}>
        <h2 className="t-title-lg" style={{ margin: 0 }}>How sources work</h2>
        <p className="c-text-2 t-body-md">Each installed addon can offer its own streams for a title. Pick one — the recommended source is the highest quality one your browser can play.</p>
        <p className="c-text-2 t-body-md">In a web browser, torrent and YouTube sources, plain-HTTP links, and links that need special headers can't be played. They are marked so you can choose a different source, or use the ArcTV app for those.</p>
        <ArcButton text="Got it" icon={<MdCheckCircle />} variant="filled" onClick={onClose} dataAttrs={{ autofocus: true }} />
      </div>
    </div>
  );
}

export function noSourcesHint(rows: AddonLookupRow[]): string {
  if (rows.length === 0) return "You don't have any addons installed. Add a stream addon under Settings → Addons to find sources.";
  if (rows.some((r) => r.lookup.kind === "failed")) return "Some of your addons didn't answer, so this list may be incomplete. Try again in a moment.";
  if (rows.every((r) => r.lookup.kind === "unsupported")) return "None of your installed addons provide streams. Add a stream addon under Settings → Addons.";
  return "Your addons were asked, but none of them has a stream for this title yet. Newer or lesser-known titles often have none.";
}

function lookupText(lookup: AddonLookupRow["lookup"]): { text: string; tone: "ok" | "muted" | "bad" } {
  switch (lookup.kind) {
    case "searching":
      return { text: "Checking…", tone: "muted" };
    case "ok":
      return { text: `${lookup.count} source${lookup.count === 1 ? "" : "s"}`, tone: "ok" };
    case "none":
      return { text: "No streams for this title", tone: "muted" };
    case "unsupported":
      return { text: "Doesn't provide streams", tone: "muted" };
    case "failed":
      return { text: lookup.reason, tone: "bad" };
  }
}

/** Which addons were asked for this title, and what each one answered — so a missing source is never a mystery. */
export function AddonResults({ rows, open }: { rows: AddonLookupRow[]; open?: boolean }) {
  if (rows.length === 0) return null;
  return (
    <details className="addonres" open={open}>
      <summary className="t-label-md c-text-2">Addon results ({rows.length})</summary>
      <ul className="addonres__list">
        {rows.map((row, index) => {
          const { text, tone } = lookupText(row.lookup);
          return (
            <li key={`${row.name}-${index}`} className="addonres__row" data-tone={tone}>
              <span className="t-label-md addonres__name">{row.name}</span>
              <span className="t-label-md addonres__text">{text}</span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/** What this browser can and can't play — the basis for every "Should play here / Can't play here" badge. */
export function DeviceSupport({ caps, streams }: { caps: DeviceCaps; streams: Stream[] }) {
  const playable = streams.filter((s) => ["yes", "unknown"].includes(deviceVerdict(s, caps).level)).length;
  return (
    <details className="addonres">
      <summary className="t-label-md c-text-2">This device: {caps.browser} — {playable} of {streams.length} sources should play</summary>
      <ul className="devcaps">
        {describeCaps(caps).map((c) => (
          <li key={c.label} className="devcaps__item" data-supported={c.supported}>
            <span aria-hidden="true">{c.supported ? "✓" : "✗"}</span> <span className="t-label-md">{c.label}</span><span className="sr-only">{c.supported ? " supported" : " not supported"}</span>
          </li>
        ))}
      </ul>
      <p className="t-label-sm c-text-3" style={{ margin: "6px 0 0", maxWidth: 560 }}>Read from your browser. Badges on each source are worked out from its file name and link, so they're a strong hint, not a promise.</p>
    </details>
  );
}
