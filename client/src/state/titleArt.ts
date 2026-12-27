import { useEffect, useState } from "react";
import type { CatalogProvider } from "../domain/provider";
import { activeProviders, useProviders } from "../domain/registry";
import { plain } from "../domain/search";
import type { ContentType } from "../domain/types";

/** The pictures of a title. */
export interface TitleArt {
  poster: string | null;
  backdrop: string | null;
}

const TIMEOUT_MS = 6000;
/** How many titles are looked up at the same time, and how many addons are asked for one title. */
const AT_ONCE = 4;
const MOST_ADDONS = 3;

const done = new Map<string, TitleArt | null>();
const inFlight = new Map<string, Promise<TitleArt | null>>();
const queue: Array<() => void> = [];
let running = 0;

const keyOf = (title: string, type: string | null) => `${type ?? ""}|${plain(title)}`;

async function oneOfAFew<T>(work: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => queue.push(go));
  running++;
  try {
    return await work();
  } finally {
    running--;
    queue.shift()?.();
  }
}

const within = <T>(work: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

/** Cinemeta first: it knows nearly every film and show by name. */
const inOrder = (providers: readonly CatalogProvider[]): CatalogProvider[] => {
  const known = (p: CatalogProvider) => (/cinemeta/i.test(`${p.id} ${p.name}`) ? 0 : 1);
  return [...providers].sort((a, b) => known(a) - known(b)).slice(0, MOST_ADDONS);
};

async function lookUp(title: string, type: ContentType | null): Promise<{ art: TitleArt | null; sure: boolean }> {
  const name = plain(title);
  let sure = true;
  for (const provider of inOrder(activeProviders())) {
    try {
      const found = (await within(provider.search(title))).find((c) => plain(c.title) === name && (type == null || c.type === type) && (c.posterUrl || c.backdropUrl));
      if (found) return { art: { poster: found.posterUrl, backdrop: found.backdropUrl }, sure: true };
    } catch {
      sure = false; // it did not answer, so not finding the title says nothing
    }
  }
  return { art: null, sure };
}

/**
 * A title's pictures, found by its name: the developer panel is only told what a title is called, not which one it is. Only a title of exactly that name and
 * kind counts, as no picture is better than another title's. Asked once per title for the session; an addon that did not answer is asked again another time.
 */
export function fetchTitleArt(title: string, type: ContentType | null): Promise<TitleArt | null> {
  const key = keyOf(title, type);
  if (done.has(key)) return Promise.resolve(done.get(key) ?? null);
  const pending = inFlight.get(key);
  if (pending) return pending;
  if (!plain(title) || activeProviders().length === 0) return Promise.resolve(null);
  const request = oneOfAFew(() => lookUp(title, type))
    .then(({ art, sure }) => {
      if (sure) done.set(key, art);
      return art;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
}

/** Test hook. */
export function resetTitleArt(): void {
  done.clear();
  inFlight.clear();
}

/** A title's pictures; null while unknown or when none were found. */
export function useTitleArt(title: string | null, type: string | null): TitleArt | null {
  const kind: ContentType | null = type === "MOVIE" || type === "TV_SHOW" ? type : null;
  const key = title ? keyOf(title, kind) : "";
  const [found, setFound] = useState<{ key: string; art: TitleArt | null }>({ key: "", art: null });
  const installed = useProviders((s) => s.providers.length);
  useEffect(() => {
    if (!title) return undefined;
    let live = true;
    void fetchTitleArt(title, kind).then((art) => live && setFound({ key, art }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the title and its kind
  }, [key, installed]);
  return found.key === key ? found.art : (done.get(key) ?? null);
}
