import { STREAMING_SERVICES } from "./streamingServices";
import type { ContentType } from "./types";

/** What someone means by a search that names a streaming service: "netflix" alone, or a title with it ("stranger things netflix"). */
export interface ServiceQuery {
  service: string;
  name: string;
  /** What to look for on the service; empty when the service is all that was typed. */
  rest: string;
  /** "netflix movies" and "netflix shows" ask for one kind only. */
  type: ContentType | null;
  /** The word used is an ordinary one too ("Mad Max", "Star Trek Discovery"): see first whether the whole search is a title. */
  unsure: boolean;
}

/** Other ways people write a service, next to its own name (which also counts without its plus, and run together). */
const ALSO: Record<string, string[]> = {
  prime: ["amazon prime video", "amazon prime", "amazon video", "prime", "amazon"],
  apple: ["apple tv", "apple"],
  max: ["hbo", "max"],
  iplayer: ["iplayer"],
  channel4: ["all 4"],
  jiohotstar: ["hotstar"],
  criterion: ["criterion"],
  curiosity: ["curiosity"],
  acorn: ["acorn"],
  claro: ["claro"],
  sky: ["sky go"],
};
/** Words that are just as likely part of a title. */
const ORDINARY = new Set(["prime", "amazon", "apple", "max", "disney", "paramount", "peacock", "shudder", "discovery", "sky", "acorn", "canal", "claro", "criterion", "curiosity", "all 4", "channel 4"]);
const LONGEST = 3; // words in a name

export const plainWords = (text: string): string =>
  text.normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().replace(/&/g, " and ").replace(/\+/g, " plus ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const phrases = (id: string, name: string): string[] => {
  const own = plainWords(name);
  return [...new Set([own, own.replace(/ plus$/, ""), own.replace(/ /g, ""), ...(ALSO[id] ?? [])])];
};
const BY_PHRASE = new Map(STREAMING_SERVICES.flatMap((s) => phrases(s.id, s.name).map((phrase) => [phrase, s] as const)));

/** The names a service goes by, for recognising it in a list of where a title can be watched. */
export const serviceNames = (id: string): string[] => {
  const service = STREAMING_SERVICES.find((s) => s.id === id);
  return service ? phrases(id, service.name) : [];
};

const KIND: Array<[RegExp, ContentType | null]> = [
  [/^(movies?|films?)$/, "MOVIE"],
  [/^((tv )?(shows?|series)|tv)$/, "TV_SHOW"],
  [/^(originals?|titles?|content)$/, null],
];

/** The service named at the start or the end of a search, or null when none is. The longest name wins ("amazon prime" over "prime"). */
export function parseServiceQuery(query: string): ServiceQuery | null {
  const words = query.trim().split(/\s+/).filter(Boolean);
  for (let count = Math.min(LONGEST, words.length); count > 0; count--) {
    for (const atEnd of [true, false]) {
      const phrase = plainWords((atEnd ? words.slice(-count) : words.slice(0, count)).join(" "));
      const service = BY_PHRASE.get(phrase);
      if (!service) continue;
      let left = atEnd ? words.slice(0, -count) : words.slice(count);
      while (left.length && plainWords(left.at(-1)!) === "") left = left.slice(0, -1); // "stranger things - netflix"
      while (left.length && plainWords(left[0]!) === "") left = left.slice(1);
      if (atEnd && left.length > 1 && /^(on|from|in|at)$/i.test(left.at(-1)!)) left = left.slice(0, -1);
      const rest = left.join(" ");
      const kind = KIND.find(([pattern]) => pattern.test(plainWords(rest)));
      return { service: service.id, name: service.name, rest: kind ? "" : rest, type: kind?.[1] ?? null, unsure: ORDINARY.has(phrase) };
    }
  }
  return null;
}
