import { RELATED_CLOSEST_COUNTS, RELATED_DISLIKED, RELATED_LAST_PLACE, RELATED_LIKED } from "./config";
import { seededRandom } from "./rotation";
import type { Interaction } from "./signals";

/** For some of the profile's own titles: the ids of what is most like it ("More like this" on its page), the closest first. */
export type Related = ReadonlyMap<string, readonly string[]>;

/**
 * The profile's own titles whose "More like this" is asked for. With more than are asked for they are drawn, stronger signals likelier, so that every
 * refresh looks at another part of a long list; the draw is fixed by the seed.
 */
export function relatedSeeds(interactions: readonly Interaction[], seed = 0): Interaction[] {
  const random = seededRandom(seed);
  const draw = (list: Interaction[], count: number) =>
    list.length <= count
      ? list
      : list
          .map((i) => ({ i, key: random() ** (1 / Math.abs(i.weight)) }))
          .sort((a, b) => b.key - a.key)
          .slice(0, count)
          .map((x) => x.i);
  return [...draw(interactions.filter((i) => i.weight > 0), RELATED_LIKED), ...draw(interactions.filter((i) => i.weight < 0), RELATED_DISLIKED)];
}

export interface Closeness {
  /** -1 … 1: how close the title is to what the profile likes (or, below zero, to what is not for it). */
  score: number;
  /** The profile's own titles it is like, the one that says most first. Disliked ones are never in it. */
  sources: Interaction[];
}

/** How close every title in the lists is to the profile's own. Being like several of them counts for more than being like one, but each next one adds half as much. */
export function closenessOf(related: Related, interactions: readonly Interaction[]): Map<string, Closeness> {
  const parts = new Map<string, Array<{ from: Interaction; amount: number }>>();
  const strongest = Math.max(...interactions.map((i) => Math.abs(i.weight)), 1);
  for (const from of interactions) {
    (related.get(from.id) ?? []).forEach((id, place, all) => {
      const near = 1 - ((1 - RELATED_LAST_PLACE) * place) / Math.max(1, all.length - 1);
      const list = parts.get(id) ?? [];
      list.push({ from, amount: (from.weight / strongest) * near });
      parts.set(id, list);
    });
  }
  const add = (amounts: number[]) => Math.min(1, amounts.sort((a, b) => b - a).reduce((sum, a, i) => sum + a / 2 ** i, 0) * RELATED_CLOSEST_COUNTS);
  return new Map(
    [...parts].map(([id, list]) => {
      const liked = list.filter((p) => p.amount > 0).sort((a, b) => b.amount - a.amount || a.from.id.localeCompare(b.from.id));
      const score = add(liked.map((p) => p.amount)) - add(list.filter((p) => p.amount < 0).map((p) => -p.amount));
      return [id, { score, sources: liked.map((p) => p.from) }];
    }),
  );
}
