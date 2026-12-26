import type { Content } from "./types";

/**
 * The titles of `pool` most like `title` by the genres they share, the closest first: for when our server has no recommendations. The same kind only, and with
 * two genres or more in common if the title has as many: nearly everything is a drama.
 */
export function closestByGenre(title: Content, pool: readonly Content[]): Content[] {
  const own = new Set(title.genres.map((g) => g.id));
  if (!own.size) return [];
  return pool
    .filter((c) => c.id !== title.id && c.type === title.type)
    .map((c) => {
      const theirs = new Set(c.genres.map((g) => g.id));
      const both = [...theirs].filter((id) => own.has(id)).length;
      return { c, both, share: both / (own.size + theirs.size - both) };
    })
    .filter((x) => x.both >= Math.min(2, own.size))
    .sort((a, b) => b.share - a.share || (b.c.rating ?? 0) - (a.c.rating ?? 0))
    .map((x) => x.c);
}
