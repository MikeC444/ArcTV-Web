import { withoutBlocked } from "../domain/blockedGenres";
import type { CatalogProvider } from "../domain/provider";
import type { Content } from "../domain/types";
import { shuffled } from "../lib/format";
import { thumbPoster } from "../lib/imageSize";
import { readJson, writeJson } from "./persist";
import { libraryKey } from "./profile";
import { serviceTitles } from "./whereToWatch";

/**
 * The three posters Home shows for each streaming service (see ServiceFans.tsx): other titles at every start of the app, the same ones until it is
 * started again. A service's list is asked for once in a while only: what comes next is kept in the browser as a shuffled deck, and each start takes
 * the next three from it, so most starts ask for nothing but the posters.
 */
export const HAND = 3;
/** Titles come from the top of the service's own (most popular first) list. */
const DECK = 36;
const DECK_AGE_MS = 2 * 24 * 60 * 60_000;
/** A new deck has the titles shown last at its bottom. */
const REMEMBERED = 12;
/** Posters tried for one service before it goes without. */
const TRIES = 9;

type Card = [id: string, poster: string];
interface Deck {
  at: number;
  /** The blocked genres it was made for: another choice makes a new one. */
  blocked: string;
  cards: Card[];
  shown: string[];
}

export interface HandAsk {
  providers: readonly CatalogProvider[];
  userId: string;
  blocked: ReadonlySet<string>;
  watched: ReadonlySet<string>;
  /** How wide a poster is drawn, in the screen's own pixels: decides the size asked for. */
  width: number;
}

const running = new Map<string, Promise<string[]>>();
const dealt = new Map<string, string[]>();
/** Titles on show for any service at this start, so that two services next to each other do not hold the same one. */
const onShow = new Set<string>();

/** For tests: as if the app were started again. */
export const forgetServiceHands = (): void => {
  running.clear();
  dealt.clear();
  onShow.clear();
};

const store = (ask: HandAsk) => libraryKey(ask.userId, "serviceHands");
const blockedKey = (ask: HandAsk) => [...ask.blocked].sort().join();
const scope = (ask: HandAsk, service: string) => `${store(ask)}|${blockedKey(ask)}|${service}`;

/** Someone with blocked genres (a kids profile) only sees a title whose genres are known to be fine. */
const allowed = (items: readonly Content[], blocked: ReadonlySet<string>): Content[] =>
  blocked.size === 0 ? [...items] : withoutBlocked([...items], blocked).filter((c) => c.genres.length > 0);

async function newDeck(ask: HandAsk, service: string, shown: string[]): Promise<Deck | null> {
  const items = allowed(await serviceTitles(ask.providers, service, ask.blocked.size === 0), ask.blocked);
  const top = items.flatMap((c): Card[] => (c.posterUrl ? [[c.id, c.posterUrl]] : [])).slice(0, DECK);
  if (top.length === 0) return null;
  const lately = (card: Card) => shown.indexOf(card[0]); // -1 for not lately, then the longest ago first
  return { at: Date.now(), blocked: blockedKey(ask), cards: shuffled(top).sort((a, b) => lately(a) - lately(b)), shown };
}

/** Loads a poster into the browser's cache; the first of these addresses that works, else null. */
async function loadPoster(addresses: readonly string[]): Promise<string | null> {
  for (const url of new Set(addresses)) {
    const ok = await new Promise<boolean>((resolve) => {
      const img = new Image();
      img.referrerPolicy = "no-referrer"; // the same request the row's own <img> makes, so the browser reuses it
      img.fetchPriority = "low"; // after the featured picture
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = url;
    });
    if (ok) return url;
  }
  return null;
}

async function deal(ask: HandAsk, service: string): Promise<string[]> {
  const kept = readJson<Record<string, Deck>>(store(ask), {})[service];
  const unwatched = (deck: Deck) => deck.cards.filter(([id]) => !ask.watched.has(id));
  let deck: Deck | null = kept && kept.blocked === blockedKey(ask) && Date.now() - kept.at < DECK_AGE_MS && unwatched(kept).length >= HAND ? kept : null;
  deck ??= await newDeck(ask, service, kept?.shown ?? []);
  if (!deck) return [];

  // titles another service holds already come last
  const cards = unwatched(deck);
  const queue = [...cards.filter(([id]) => !onShow.has(id)), ...cards.filter(([id]) => onShow.has(id))].slice(0, TRIES);
  const hand: { id: string; url: string }[] = [];
  const used = new Set<string>();
  while (hand.length < HAND && queue.length > 0) {
    const next = queue.splice(0, HAND - hand.length);
    next.forEach(([id]) => (used.add(id), onShow.add(id)));
    const urls = await Promise.all(next.map(([, poster]) => loadPoster([thumbPoster(poster, ask.width), poster])));
    urls.forEach((url, i) => (url ? hand.push({ id: next[i]![0], url }) : onShow.delete(next[i]![0])));
  }
  if (hand.length === 0) return []; // offline, say: the deck stays as it was
  const ids = hand.map((h) => h.id);
  const all = readJson<Record<string, Deck>>(store(ask), {}); // read again: other services were dealt meanwhile
  writeJson(store(ask), { ...all, [service]: { ...deck, cards: deck.cards.filter(([id]) => !used.has(id)), shown: [...deck.shown.filter((id) => !ids.includes(id)), ...ids].slice(-REMEMBERED) } });
  return hand.map((h) => h.url);
}

/** What `serviceHand` has already found at this start, to draw at once when Home opens again. */
export const knownHand = (ask: HandAsk, service: string): string[] | null => dealt.get(scope(ask, service)) ?? null;

/** This start's posters for a service (the middle one first), already loaded. Fewer than three, or none, when it has no more. Never throws. */
export function serviceHand(ask: HandAsk, service: string): Promise<string[]> {
  const key = scope(ask, service);
  const known = running.get(key);
  if (known) return known;
  const run = deal(ask, service)
    .catch(() => [] as string[])
    .then((hand) => {
      if (hand.length > 0) dealt.set(key, hand);
      else running.delete(key); // it may do better the next time Home opens
      return hand;
    });
  running.set(key, run);
  return run;
}
