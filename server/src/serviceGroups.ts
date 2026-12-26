/**
 * What makes each streaming service's page its own: Disney+'s brands, HBO's originals, the BBC's channels and so on. Each group is a few TMDB filters
 * (studios, channels, themes) or a list chosen by hand (IMDb ids) where TMDB has no such thing as "everything Star Trek".
 */
import type { TitleType } from "./tmdb.js";

/** TMDB "discover" filters; several ids joined by | mean any of them. */
export type Filters = Record<string, string>;
export interface Group {
  MOVIE?: Filters | string[];
  TV_SHOW?: Filters | string[];
  /** Only series with at least this many seasons, the most watched first: things to put on again. */
  seasons?: number;
}
export interface GroupedService {
  /** What TMDB's list of providers calls it, in plain words. */
  names: string[];
  /** The country whose list is used where the viewer's own has hardly anything on it. */
  home: string;
  groups: Record<string, Group>;
}

const HORROR = "27";
const COMEDY = "35";
const scary = (keywords: string): Group => ({ MOVIE: { with_genres: HORROR, with_keywords: keywords } });
const channel = (network: string): Group => ({ TV_SHOW: { with_networks: network } });

export const GROUPED: Record<string, GroupedService> = {
  disney: {
    names: ["disney plus"],
    home: "US",
    groups: {
      // Walt Disney Pictures, Animation Studios and Productions; Disney Channel, Disney XD and Disney Junior
      disney: { MOVIE: { with_companies: "2|6125|3166" }, TV_SHOW: { with_networks: "54|44|281" } },
      pixar: { MOVIE: { with_companies: "3" }, TV_SHOW: { with_companies: "3" } },
      // Marvel Studios, Marvel Television
      marvel: { MOVIE: { with_companies: "420" }, TV_SHOW: { with_companies: "420|38679" } },
      starwars: {
        MOVIE: ["tt30825738", "tt0076759", "tt0080684", "tt0086190", "tt3748528", "tt0121766", "tt0120915", "tt0121765", "tt2488496", "tt2527336", "tt2527338", "tt3778644", "tt1185834"],
        TV_SHOW: ["tt8111088", "tt9253284", "tt13622776", "tt36594331", "tt8466564", "tt0458290", "tt13668894", "tt20600980", "tt12708542", "tt12262202", "tt2930604", "tt13622982", "tt20723374", "tt32019314", "tt36414431", "tt8336340", "tt20674124"],
      },
      // National Geographic, its Films and its Documentary Films; the channel
      natgeo: { MOVIE: { with_companies: "7521|114038|189457" }, TV_SHOW: { with_networks: "43" } },
    },
  },
  max: {
    names: ["hbo max", "max"],
    home: "US",
    groups: {
      originals: { TV_SHOW: { with_networks: "49", "vote_count.gte": "300", without_genres: "10762" } }, // not the children's programmes it once showed (Sesame Street)
      // DC, DC Entertainment, DC Films, DC Studios
      dc: { MOVIE: { with_companies: "429|9993|128064|184898" }, TV_SHOW: { with_companies: "429|9993|128064|184898" } },
    },
  },
  paramount: {
    names: ["paramount plus"],
    home: "US",
    groups: {
      startrek: {
        MOVIE: ["tt0796366", "tt1408101", "tt2660888", "tt0084726", "tt0117731", "tt0092007", "tt0079945", "tt0088170", "tt0098382", "tt0102975", "tt0111280", "tt0120844", "tt0253754", "tt9603060"],
        TV_SHOW: ["tt12327578", "tt0092455", "tt0060028", "tt8806524", "tt8622160", "tt0106145", "tt0112178", "tt5171438", "tt9184820", "tt0244365", "tt9795876", "tt0069637", "tt9059594"],
      },
      yellowstone: { TV_SHOW: ["tt4236770", "tt34991493", "tt36849871", "tt13991232", "tt18335752"] },
      missionimpossible: { MOVIE: ["tt9603208", "tt9603212", "tt4912910", "tt2381249", "tt1229238", "tt0117060", "tt0317919", "tt0120755"], TV_SHOW: ["tt0060009", "tt0094511"] },
      spongebob: { MOVIE: ["tt23572848", "tt0345950", "tt2279373", "tt4823776", "tt23063732", "tt32560777"], TV_SHOW: ["tt0206512", "tt12915960", "tt10436284"] },
    },
  },
  prime: { names: ["amazon prime video"], home: "US", groups: { originals: { TV_SHOW: { with_networks: "1024", "vote_count.gte": "300" } } } },
  apple: { names: ["apple tv", "apple tv plus"], home: "US", groups: { originals: { TV_SHOW: { with_networks: "2552", "vote_count.gte": "150" } } } },
  iplayer: { names: ["bbc iplayer"], home: "GB", groups: { one: channel("4"), two: channel("332"), three: channel("3"), four: channel("100") } },
  shudder: {
    names: ["shudder"],
    home: "US",
    groups: {
      slashers: scary("12339"),
      zombies: scary("12377|10327"), // zombie, undead
      ghosts: scary("162846|3358|10224|3350"), // ghost, haunted house, haunting, poltergeist
      monsters: scary("1299|13031|158126|11100|161791"), // monster, creature, creature feature, giant monster, kaiju
      possession: scary("161261|9712|2626"), // demonic possession, possession, exorcism
    },
  },
  peacock: { names: ["peacock", "peacock premium"], home: "US", groups: { comfort: { TV_SHOW: { with_genres: COMEDY, with_original_language: "en" }, seasons: 5 } } },
};

/** Services whose page shows what is new: the country whose broadcasts are looked through, and the kinds of programme that count. */
export interface EpisodesOf {
  names: string[];
  home: string;
  country: string;
  /** TVmaze's name for the service, for what only streams there. */
  channel: string;
  types: string[];
  /** Hours after it was on television that an episode is on the service. */
  delay: number;
}
export const EPISODES: Record<string, EpisodesOf> = {
  crunchyroll: { names: ["crunchyroll"], home: "US", country: "JP", channel: "Crunchyroll", types: ["Animation"], delay: 0 },
  hulu: { names: ["hulu"], home: "US", country: "US", channel: "Hulu", types: ["Scripted", "Animation", "Reality", "Documentary"], delay: 8 },
};

export const typesOf = (group: Group): TitleType[] => (["MOVIE", "TV_SHOW"] as const).filter((t) => group[t]);
