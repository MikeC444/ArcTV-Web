import type { ContentType } from "../domain/types";
import { api } from "../lib/api";
import { globalKey, readJson, writeJson } from "./persist";
import type { GroupTitle } from "./serviceGroups";

/** "More like this" of the titles that shape "Picked for you". Kept in this browser, so that only new ones are asked for. */
const KEY = globalKey("recRelated");
const KEEP_MS = 5 * 24 * 3600_000;
const MOST_KEPT = 40;
const AT_ONCE = 3;
type Store = Record<string, { at: number; items: GroupTitle[] }>;

const running = new Map<string, Promise<GroupTitle[] | null>>();

function ask(id: string, type: ContentType): Promise<GroupTitle[] | null> {
  let run = running.get(id);
  if (!run) {
    run = api<{ available: boolean; items: GroupTitle[] }>(`/similar?imdbId=${id}&type=${type}`)
      .then(
        ({ available, items }) => {
          if (!available) return null;
          const store = { ...readJson<Store>(KEY, {}), [id]: { at: Date.now(), items } };
          writeJson(KEY, Object.fromEntries(Object.entries(store).sort((a, b) => b[1].at - a[1].at).slice(0, MOST_KEPT)));
          return items;
        },
        () => null,
      )
      .finally(() => running.delete(id));
    running.set(id, run);
  }
  return run;
}

/**
 * What is most like each of these titles, the closest first. It answers at once with `enough` of them kept from before, and otherwise after `waitMs` at the
 * latest, with what is there by then: the others are still fetched, for the next time. One that cannot be had is left out. Never throws.
 */
export async function loadRelated(titles: ReadonlyArray<{ id: string; type: ContentType }>, waitMs: number, enough: number): Promise<Map<string, GroupTitle[]>> {
  const out = new Map<string, GroupTitle[]>();
  const store = readJson<Store>(KEY, {});
  const missing = titles.filter(({ id }) => {
    const hit = store[id];
    if (hit && Date.now() - hit.at < KEEP_MS) out.set(id, hit.items);
    return !out.has(id) && /^tt\d+$/.test(id);
  });
  if (missing.length === 0) return out;
  let next = 0;
  let late = false;
  const worker = async () => {
    while (next < missing.length) {
      const { id, type } = missing[next++]!;
      const items = await ask(id, type);
      if (items && !late) out.set(id, items);
    }
  };
  const all = Promise.all(Array.from({ length: AT_ONCE }, worker));
  if (out.size < enough) await Promise.race([all, new Promise((resolve) => setTimeout(resolve, waitMs))]);
  late = true;
  return out;
}
