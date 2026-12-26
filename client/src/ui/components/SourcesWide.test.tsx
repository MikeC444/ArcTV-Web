import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeviceCaps } from "../../domain/deviceSupport";
import type { Content, ResolutionTier, Stream } from "../../domain/types";
import { groupByQuality } from "./SourceParts";
import { SourcesWide } from "./SourcesWide";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const film: Content = { id: "f", type: "MOVIE", title: "Film", description: "", posterUrl: null, backdropUrl: null, year: 1994, runtimeMinutes: 142, rating: 9, genres: [], cast: [], seasons: [], watched: false, providerId: "a" };
const stream = (id: string, resolutionTier: ResolutionTier, extra: Partial<Stream> = {}): Stream => ({ id, resolutionTier, providerLabel: "Addon", qualityBadge: "HD", releaseTitle: `${id}.mp4`, descriptor: `${id}.mp4`, url: `https://x.test/${id}.mp4`, ...extra }) as Stream;

const caps = { browser: "Chrome", containers: { mp4: true }, video: { h264: true }, audio: { aac: true } } as unknown as DeviceCaps;

describe("groupByQuality", () => {
  it("has a group for each quality there is, sharpest first, each with the source most likely to start here", () => {
    const groups = groupByQuality([stream("a", "HD_720P"), stream("torrent", "UHD_4K", { url: null, infoHash: "a".repeat(40) }), stream("wait", "HD_720P", { debrid: { service: "RD", cached: false } }), stream("ready", "UHD_4K")] as Stream[], null, caps);
    expect(groups.map((g) => [g.tier, g.best.id, g.streams.length])).toEqual([["UHD_4K", "ready", 2], ["HD_720P", "a", 2]]);
  });

  it("puts the recommended source on its quality's tile", () => {
    expect(groupByQuality([stream("a", "HD_720P"), stream("b", "HD_720P")], "b")[0]!.best.id).toBe("b");
  });

  it("is empty without sources", () => expect(groupByQuality([], null)).toEqual([]));
});

describe("SourcesWide", () => {
  let host: HTMLDivElement;
  let root: Root;
  const onSelect = vi.fn();
  beforeEach(() => {
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    onSelect.mockClear();
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const show = (streams: Stream[], recommendedId: string | null, searchingMore = false) =>
    act(() =>
      root.render(
        <MemoryRouter>
          <SourcesWide state={{ kind: "loaded", content: film, streams, addons: [], recommendedId, searchingMore, autoSelect: null }} season={null} episode={null} smartNote={null} onBack={vi.fn()} onSelect={onSelect} onManage={vi.fn()} onRetry={vi.fn()} />
        </MemoryRouter>,
      ),
    );
  const chosen = () => host.querySelector('.qtile__face[aria-pressed="true"] .qtile__name')?.textContent;

  it("follows the recommendation as sources arrive, until a quality is pressed", () => {
    show([stream("a", "HD_720P")], "a", true);
    expect(chosen()).toBe("720p");
    show([stream("a", "HD_720P"), stream("b", "FHD_1080P")], "b", true);
    expect(chosen()).toBe("1080p");
    act(() => host.querySelectorAll<HTMLElement>(".qtile__face")[1]!.click());
    show([stream("a", "HD_720P"), stream("b", "FHD_1080P"), stream("c", "UHD_4K")], "c");
    expect(chosen()).toBe("720p");
  });

  it("leaves out what a source doesn't say", () => {
    show([stream("a", "HD_720P")], "a");
    const line = host.querySelector(".srow")!.textContent!;
    expect(line).not.toMatch(/Starts straight away|May take minutes|seeders|null|undefined/);
    show([stream("a", "HD_720P", { debrid: { service: "RD", cached: true } })], "a");
    expect(host.querySelector(".srow")!.textContent).toContain("Starts straight away");
  });

  it("says so when there is nothing, and asks no question then", () => {
    show([], null);
    expect(host.querySelector("h1")!.textContent).toBe("No sources found");
    expect(host.querySelector(".qtile")).toBeNull();
  });
});
