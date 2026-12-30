import { isBlocked, withoutBlocked } from "../domain/blockedGenres";
import { hasWideBackdrop } from "../domain/heroPool";
import type { CatalogProvider } from "../domain/provider";
import type { Content } from "../domain/types";
import { shuffled } from "../lib/format";
import { sharpBackdrop } from "../lib/imageSize";
import { readJson, writeJson } from "./persist";
import { libraryKey } from "./profile";
import { fetchTitleDetails } from "./titleLogo";
import { serviceTitles } from "./whereToWatch";

/**
 * What Home's featured card shows while a streaming service is pointed at: one title of that service, chosen anew each time the app starts and kept until
 * it is started again. The last ones shown are remembered in the browser, so a service does not come back with the same title.
 */
export interface ServicePreview {
  service: string;
  content: Content;
  /** The address that loaded: ready in the browser's cache, so it can be shown at once. */
  picture: string;
}

/** Titles come from the top of the service's own (most popular first) list. */
const POOL = 40;
/** So many starts of the app before a service may show the same title again. */
const REMEMBERED = 15;
/** Titles tried for one service (no picture, or a genre the person blocked) before it goes without. */
const TRIES = 4;
const DETAILS_WAIT_MS = 2500;

type Shown = Record<string, string[]>;

/** The titles to try for a service, best first: ones not shown lately in a random order, then the ones shown longest ago. `recent` has the latest last. */
export function previewOrder(items: readonly Content[], recent: readonly string[], random: () => number = Math.random): Content[] {
  const pool = items.slice(0, POOL);
  const fresh = shuffled(pool.filter((c) => !recent.includes(c.id)), random);
  const wide = fresh.filter(hasWideBackdrop);
  const before = recent.map((id) => pool.find((c) => c.id === id)).filter((c): c is Content => c !== undefined);
  return [...wide, ...fresh.filter((c) => !hasWideBackdrop(c)), ...before];
}

export interface PreviewAsk {
  providers: readonly CatalogProvider[];
  userId: string;
  blocked: ReadonlySet<string>;
  watched: ReadonlySet<string>;
}

const lists = new Map<string, Promise<Content[]>>();
const previews = new Map<string, Promise<ServicePreview | null>>();

/** For tests: as if the app were started again. */
export const forgetServicePreviews = (): void => {
  lists.clear();
  previews.clear();
};

const scope = (ask: PreviewAsk, service: string) => `${libraryKey(ask.userId, "servicePreviews")}|${[...ask.blocked].sort().join()}|${service}`;

/** The service's titles this person may be shown. Asked once; a service that answered nothing is asked again next time. */
function serviceList(ask: PreviewAsk, service: string): Promise<Content[]> {
  const key = scope(ask, service);
  const known = lists.get(key);
  if (known) return known;
  const run = serviceTitles(ask.providers, service, ask.blocked.size === 0)
    .then((items) => withoutBlocked([...items], ask.blocked).filter((c) => !ask.watched.has(c.id)))
    .catch(() => [] as Content[])
    .then((items) => {
      if (items.length === 0) lists.delete(key);
      return items;
    });
  lists.set(key, run);
  return run;
}

/** Loads a picture into the browser's cache; the first of these addresses that works, else null. */
async function loadPicture(addresses: readonly string[]): Promise<string | null> {
  for (const url of new Set(addresses)) {
    const ok = await new Promise<boolean>((resolve) => {
      const img = new Image();
      img.referrerPolicy = "no-referrer"; // the same request the card's own <img> makes, so the browser reuses it
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = url;
    });
    if (ok) return url;
  }
  return null;
}

const within = <T,>(work: Promise<T>, ms: number, fallback: T): Promise<T> => Promise.race([work, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);

/** The title with what its own page knows about it (its logo, year, length…); the list's own picture is kept where it is a wide one. */
function withDetails(content: Content, detail: Content | null): Content {
  if (!detail) return content;
  return {
    ...content,
    description: content.description || detail.description,
    logoUrl: content.logoUrl ?? detail.logoUrl,
    backdropUrl: hasWideBackdrop(content) ? content.backdropUrl : detail.backdropUrl ?? null,
    year: content.year ?? detail.year,
    ageRating: content.ageRating ?? detail.ageRating,
    runtimeMinutes: content.runtimeMinutes ?? detail.runtimeMinutes,
    rating: content.rating ?? detail.rating,
    genres: content.genres.length ? content.genres : detail.genres,
  };
}

/** Lists that send a title whole (the Streaming Catalogs addon does) save the look-up of its details. */
const isComplete = (c: Content): boolean => hasWideBackdrop(c) && Boolean(c.logoUrl) && c.genres.length > 0;

async function prepare(ask: PreviewAsk, service: string): Promise<ServicePreview | null> {
  const store = libraryKey(ask.userId, "servicePreviews");
  const recent = readJson<Shown>(store, {})[service] ?? [];
  for (const candidate of previewOrder(await serviceList(ask, service), recent).slice(0, TRIES)) {
    const detail = candidate.providerId && !isComplete(candidate) ? await within(fetchTitleDetails(candidate.providerId, candidate.type, candidate.id), DETAILS_WAIT_MS, null) : null;
    const content = withDetails(candidate, detail);
    // someone with blocked genres (a kids profile) only sees a title whose genres are known to be fine
    if (ask.blocked.size > 0 && (content.genres.length === 0 || isBlocked(content, ask.blocked))) continue;
    if (!hasWideBackdrop(content)) continue;
    const [picture] = await Promise.all([loadPicture([sharpBackdrop(content.backdropUrl)!, content.backdropUrl!]), content.logoUrl ? within(loadPicture([content.logoUrl]), DETAILS_WAIT_MS, null) : null]);
    if (!picture) continue;
    const now = readJson<Shown>(store, {});
    writeJson(store, { ...now, [service]: [...(now[service] ?? []).filter((id) => id !== content.id), content.id].slice(-REMEMBERED) });
    return { service, content, picture };
  }
  return null;
}

/** This start's title for a service, with its picture and logo already loaded. The same one until the app is started again; null when it has none to show. Never throws. */
export function servicePreview(ask: PreviewAsk, service: string): Promise<ServicePreview | null> {
  const key = scope(ask, service);
  const known = previews.get(key);
  if (known) return known;
  const run = prepare(ask, service)
    .catch(() => null)
    .then((preview) => {
      if (!preview) previews.delete(key); // the next time it is pointed at it may do better
      return preview;
    });
  previews.set(key, run);
  return run;
}
