import type { ContentType } from "./types";

/** One tile of a service's own row. Its id is the name of the group on our server (server/src/serviceGroups.ts). */
export interface FeatureTile {
  id: string;
  name: string;
  /** The title (IMDb id) whose picture is behind it. */
  art: string;
  /** Shows that title's own logo rather than the name in letters. */
  logo?: boolean;
  note?: string;
  /** The colour (r, g, b) laid over the picture. */
  tint: string;
}
interface Base {
  title: string;
  /** Left out: both. The row is not shown when the page is set to the other kind. */
  kind?: ContentType;
}
/** What each service's page has that no other page has, the way Netflix's has its Top 10. */
export type ServiceFeature =
  | (Base & { look: "brands" | "universes" | "channels" | "fears"; tiles: FeatureTile[] })
  | (Base & { look: "cards" | "spotlight" | "carousel" | "boxsets"; group: string; /** The heading when all of them are listed. */ all?: string; tile?: FeatureTile })
  | (Base & { look: "week" | "episodes" });

export const SERVICE_FEATURES: Record<string, ServiceFeature> = {
  disney: {
    look: "brands",
    title: "Explore the brands",
    tiles: [
      { id: "disney", name: "Disney", art: "tt2294629", tint: "6, 20, 60" },
      { id: "pixar", name: "Pixar", art: "tt0114709", tint: "8, 34, 62" },
      { id: "marvel", name: "Marvel", art: "tt0848228", tint: "20, 0, 0" },
      { id: "starwars", name: "Star Wars", art: "tt0076759", logo: true, tint: "0, 0, 0" },
      { id: "natgeo", name: "National Geographic", art: "tt7775622", tint: "20, 14, 0" },
    ],
  },
  max: { look: "cards", title: "HBO Originals", kind: "TV_SHOW", group: "originals", all: "HBO Originals", tile: { id: "dc", name: "DC", art: "tt0468569", note: "Batman, Superman and more", tint: "4, 34, 104" } },
  paramount: {
    look: "universes",
    title: "Universes",
    tiles: [
      { id: "startrek", name: "Star Trek", art: "tt0796366", logo: true, note: "Every film and series", tint: "0, 16, 58" },
      { id: "yellowstone", name: "Yellowstone", art: "tt4236770", logo: true, note: "The show and its spin-offs", tint: "0, 16, 58" },
      { id: "missionimpossible", name: "Mission: Impossible", art: "tt0117060", logo: true, note: "The films and the series", tint: "0, 16, 58" },
      { id: "spongebob", name: "SpongeBob", art: "tt0206512", logo: true, note: "The show and the films", tint: "0, 16, 58" },
    ],
  },
  crunchyroll: { look: "week", title: "New episodes this week", kind: "TV_SHOW" },
  prime: { look: "spotlight", title: "Amazon Originals", kind: "TV_SHOW", group: "originals", all: "Amazon Originals" },
  apple: { look: "carousel", title: "Apple Originals", kind: "TV_SHOW", group: "originals", all: "Apple Originals" },
  hulu: { look: "episodes", title: "New episodes", kind: "TV_SHOW" },
  iplayer: {
    look: "channels",
    title: "Channels",
    kind: "TV_SHOW",
    tiles: [
      { id: "one", name: "BBC One", art: "tt0436992", tint: "214, 40, 30" },
      { id: "two", name: "BBC Two", art: "tt2442560", tint: "0, 128, 110" },
      { id: "three", name: "BBC Three", art: "tt5687612", tint: "214, 0, 116" },
      { id: "four", name: "BBC Four", art: "tt4082744", tint: "98, 68, 214" },
    ],
  },
  shudder: {
    look: "fears",
    title: "Pick your fear",
    kind: "MOVIE",
    tiles: [
      { id: "slashers", name: "Slashers", art: "tt0077651", tint: "36, 0, 0" },
      { id: "zombies", name: "Zombies", art: "tt5700672", tint: "36, 0, 0" },
      { id: "ghosts", name: "Ghosts", art: "tt7069210", tint: "36, 0, 0" },
      { id: "monsters", name: "Monsters", art: "tt0084787", tint: "36, 0, 0" },
      { id: "possession", name: "Possession", art: "tt0070047", tint: "36, 0, 0" },
    ],
  },
  peacock: { look: "boxsets", title: "Comfort TV", kind: "TV_SHOW", group: "comfort" },
};

/** What a chosen group is called above its titles, or null when the service has no such group. */
export function groupHeading(service: string, serviceName: string, group: string | null): string | null {
  const feature = Object.hasOwn(SERVICE_FEATURES, service) ? SERVICE_FEATURES[service] : undefined;
  if (!feature || !group) return null;
  if ("group" in feature && feature.group === group && feature.all) return feature.all;
  const tile = "tiles" in feature ? feature.tiles.find((t) => t.id === group) : "tile" in feature && feature.tile?.id === group ? feature.tile : undefined;
  return tile ? `${tile.name} on ${serviceName}` : null;
}
