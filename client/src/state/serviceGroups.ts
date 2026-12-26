import { useCallback, useEffect, useRef, useState } from "react";
import type { Content, ContentType } from "../domain/types";
import { api } from "../lib/api";
import { distinctBy, interleave } from "../lib/format";
import { viewerRegion } from "./streamingTitles";

export interface GroupTitle {
  imdbId: string;
  type: ContentType;
  title: string;
  year: number | null;
  rating: number | null;
  overview: string;
  poster: string | null;
  backdrop: string | null;
  genres: string[];
  seasons?: number;
}
export type GroupContent = Content & { /** How many seasons it has, where the row is about that. */ seasonCount?: number };
export interface GroupPage {
  available: boolean;
  items: GroupContent[];
  totalPages: number;
}

export interface NewEpisode {
  content: Content;
  season: number;
  number: number | null;
  airs: Date;
  weight: number;
}

/** Everything fetched so far, for the session: coming back to a page finds it as it was. Only answers are kept, never failures. */
const pages = new Map<string, Promise<GroupPage>>();
const episodeLists = new Map<string, { at: number; list: NewEpisode[] }>();
const EPISODES_MS = 30 * 60_000;
const NONE: GroupPage = { available: false, items: [], totalPages: 0 };
/** For tests. */
export const forgetServiceGroups = (): void => {
  pages.clear();
  episodeLists.clear();
  loaded.clear();
};

const blank = { cast: [], seasons: [], watched: false };
const genre = (name: string) => ({ id: name.toLowerCase(), name });

/** A title as our server lists it, as the app's own. */
export const fromListed = ({ imdbId, overview, poster, backdrop, genres, seasons, ...t }: GroupTitle, providerId: string | null): GroupContent => ({ ...blank, ...t, id: imdbId, description: overview, posterUrl: poster, backdropUrl: backdrop, genres: genres.map(genre), providerId, ...(seasons ? { seasonCount: seasons } : {}) });

/** One page (about 20) of a group of a service's titles (Disney+'s Pixar, HBO's originals), from our server. Never throws: a failed ask is "not available". */
export function fetchServiceGroup(service: string, group: string, type: ContentType, page: number, providerId: string | null): Promise<GroupPage> {
  const query = new URLSearchParams({ service, group, type, page: String(page), region: viewerRegion() }).toString();
  const key = `${providerId}|${query}`;
  let run = pages.get(key);
  if (!run) {
    run = api<Omit<GroupPage, "items"> & { items: GroupTitle[] }>(`/service-titles?${query}`).then(
      (answer) => ({
        available: answer.available,
        totalPages: answer.totalPages,
        items: answer.items.map((t) => fromListed(t, providerId)),
      }),
      () => NONE,
    );
    pages.set(key, run);
    void run.then((answer) => !answer.available && pages.delete(key));
  }
  return run;
}

/** Every episode that comes to a service in the week from `from` ("2026-12-21"), or null when it cannot be had. */
export async function fetchNewEpisodes(service: string, from: string, providerId: string | null): Promise<NewEpisode[] | null> {
  const key = `${providerId}|${service}|${from}`;
  const hit = episodeLists.get(key);
  if (hit && Date.now() - hit.at < EPISODES_MS) return hit.list;
  try {
    const answer = await api<{ available: boolean; episodes: Array<{ imdbId: string; show: string; year: number | null; overview: string; poster: string | null; genres: string[]; season: number; number: number | null; airs: string; weight: number }> }>(
      `/service-episodes?${new URLSearchParams({ service, from, region: viewerRegion() })}`,
    );
    if (!answer.available) return null;
    const list = answer.episodes.map((e) => ({
      content: { ...blank, id: e.imdbId, type: "TV_SHOW" as const, title: e.show, description: e.overview, posterUrl: e.poster, backdropUrl: null, year: e.year, genres: e.genres.map(genre), providerId },
      season: e.season,
      number: e.number,
      airs: new Date(e.airs),
      weight: e.weight,
    }));
    episodeLists.set(key, { at: Date.now(), list });
    return list;
  } catch {
    return null;
  }
}

interface Loaded {
  items: Content[];
  page: number;
  hasMore: boolean;
}
const loaded = new Map<string, Loaded>();
const START: Loaded = { items: [], page: 0, hasMore: true };

/** The films and series of a chosen group, a page of each at a time as the page is scrolled. `group` null: nothing is asked. */
export function useGroupPager(service: string, group: string | null, providerId: string | null) {
  const key = group ? `${providerId}|${service}|${group}` : "";
  const [, redraw] = useState(0);
  const [failedKey, setFailedKey] = useState("");
  const busy = useRef("");
  const now = loaded.get(key) ?? START;

  const loadMore = useCallback(() => {
    const at = loaded.get(key) ?? START;
    if (!group || !at.hasMore || busy.current === key) return;
    busy.current = key;
    const page = at.page + 1;
    void Promise.all((["MOVIE", "TV_SHOW"] as const).map((type) => fetchServiceGroup(service, group, type, page, providerId))).then((both) => {
      if (busy.current === key) busy.current = "";
      if (both.every((b) => !b.available)) {
        if (at.page === 0) setFailedKey(key);
        else loaded.set(key, { ...at, hasMore: false });
      } else {
        loaded.set(key, { items: distinctBy([...at.items, ...interleave(both.map((b) => b.items as Content[]))], (c) => c.id), page, hasMore: both.some((b) => page < b.totalPages) });
      }
      redraw((n) => n + 1);
    });
  }, [key, service, group, providerId]);

  useEffect(() => {
    if (group && !loaded.has(key)) loadMore();
  }, [group, key, loadMore]);

  const retry = useCallback(() => {
    setFailedKey("");
    loadMore();
  }, [loadMore]);
  return { items: now.items, status: now.page > 0 ? ("loaded" as const) : failedKey === key && group ? ("error" as const) : ("loading" as const), hasMore: now.hasMore, loadMore, retry };
}
