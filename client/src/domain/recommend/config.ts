/**
 * "Picked for you" — every number that shapes the recommendation lives here, named, so tuning never means hunting through logic.
 * The score is an internal ranking value only. It is not the IMDb rating, a star rating, or a probability that someone will enjoy a film.
 */

/** What one movie says about a profile's taste. The strongest applicable signal wins; explicit feedback always takes precedence. */
export const SIGNAL_WEIGHTS = {
  like: 5,
  dislike: -5,
  /** Finished the movie (the app's own completion rule), with no explicit feedback. */
  completed: 2,
  /** On the watchlist, with no explicit feedback and not finished. */
  watchlist: 1,
} as const;

/** How the three similarities combine. A category with no usable data is left out and the rest are renormalised. */
export const CATEGORY_WEIGHTS = {
  genre: 0.6,
  director: 0.25,
  cast: 0.15,
} as const;

/**
 * The ranking score: how close a title is to the profile's own ("More like this", related.ts), its taste (the similarity above), and how well it is rated.
 * Without any "More like this" lists only taste and rating count.
 */
export const SCORE_WEIGHTS = { related: 0.6, taste: 0.4, quality: 0.4 } as const;
/** How many of the profile's own titles are asked "what is like it", and how long the row waits for the answers. */
export const RELATED_LIKED = 12;
export const RELATED_DISLIKED = 3;
export const RELATED_WAIT_MS = 4500;
/** With this many of them kept from before it does not wait: the others are there next time. */
export const RELATED_ENOUGH = 5;
/** The last of a list counts this much, the first 1. */
export const RELATED_LAST_PLACE = 0.3;
/** Being the closest to one liked title is worth this much; being like more of them brings it to 1. */
export const RELATED_CLOSEST_COUNTS = 0.7;
/** How many of the shortlist (see below) may come from those lists. */
export const SHORTLIST_RELATED = 45;
/** Rated below this a title is not picked. */
export const MIN_RATING = 5.5;
/** A series for someone who only likes films (or the other way round) counts this much, so it only fills up a row. */
export const OTHER_TYPE_WEIGHT = 0.4;

export const MAX_RESULTS = 20;

/**
 * Composition step (rotation.ts): the row follows the profile's own taste split across genres and a refresh swaps most of it. The best
 * ROTATION_ANCHORS picks always stay; the other places go to genres in proportion to the profile's taste, each drawn from that genre's other
 * genuinely scored candidates that score at least ROTATION_FLOOR of that genre's best. A candidate shown in the previous row counts
 * ROTATION_REPEAT_WEIGHT times as much in the draw, so most of the row is different next time.
 */
export const ROTATION_ANCHORS = 5;
export const ROTATION_FLOOR = 0.6;
export const ROTATION_REPEAT_WEIGHT = 0.15;

/** Shortlist: so every genre the profile likes has candidates to score, each gets this many (at least) out of a budget shared by taste share. */
export const SHORTLIST_GENRE_BUDGET = 36;
export const SHORTLIST_GENRE_MIN = 4;

/** Diversity step (applied after scoring, separate from it): one movie of the profile's can be the stated reason for at most this many picks (more when there are few titles to name, see `picksPerSource`), and the shortlist is drawn from across the whole list. */
export const MAX_PICKS_PER_SOURCE = 3;
/** With only a few titles of the profile's to name, each may explain more picks: otherwise the reason would often be one that fits less well. */
export const picksPerSource = (titles: number): number => Math.max(MAX_PICKS_PER_SOURCE, Math.ceil((1.5 * MAX_RESULTS) / Math.max(1, titles)));
/** Shortlist: this many by overall genre match, the rest taken round-robin from the best matches of each of the profile's own movies. */
export const SHORTLIST_BY_SCORE = 20;
/** How many of the profile's own movies take a turn in the round-robin (strongest signals first). */
export const SHORTLIST_SOURCE_MOVIES = 12;

/** Fewer than this many interactions (with at least one positive) and the row is the labelled popular-movies fallback instead. */
export const MIN_INTERACTIONS_FOR_PERSONALISATION = 3;

/** Billing-order cast beyond this adds noise, not taste. */
export const CAST_FEATURE_LIMIT = 12;

/** Network budget: how many candidates get a detail lookup per refresh, how many of the profile's own movies are looked up, and how many run at once. */
export const CANDIDATE_DETAIL_FETCH_LIMIT = 60;
export const INTERACTION_DETAIL_FETCH_LIMIT = 60;
export const DETAIL_FETCH_CONCURRENCY = 4;

/** Persistent per-browser cache of movie features (genres / directors / cast) so a refresh rarely touches the network. */
export const FEATURE_CACHE_MAX_ENTRIES = 800;
export const FEATURE_CACHE_TTL_MS = 30 * 24 * 3600_000;

export const PICKED_ROW_ID = "picked_for_you";
/** How long a title removed from "Picked for you" stays out of the row; after that the algorithm decides again whether it is still a good pick. */
export const PICKED_DISMISS_DAYS = 5;
export const PICKED_ROW_TITLE = "Picked for you · ArcTV Plus";
export const POPULAR_ROW_TITLE = "Popular movies, not personalised yet · ArcTV Plus";
