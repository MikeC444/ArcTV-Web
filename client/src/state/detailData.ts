import { useCallback, useEffect, useRef, useState } from "react";
import { loadDetails } from "../domain/detailSource";
import { useProviders } from "../domain/registry";
import type { Content, ContentType } from "../domain/types";
import { api } from "../lib/api";
import { isBlocked, withoutBlocked } from "../domain/blockedGenres";
import { effectiveBlockedSet, isKidsProfile } from "./blockedGenres";
import { distinctBy } from "../lib/format";
import { useAddonsReady, withWatched } from "./hooks";
import { fetchTrailerId } from "./trailer";
import { fromListed, type GroupTitle } from "./serviceGroups";
import { closestByGenre } from "../domain/similar";
import { mergeCast, type TmdbCastEntry } from "../domain/castMerge";
import { consumeDetailPreview } from "./pendingDetail";

const MOST_SIMILAR = 15;
const ENOUGH_SIMILAR = 6;

/** DetailViewModel.kt */
export type DetailState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "success"; content: Content; /** Null while they are being looked up. */ similar: Content[] | null };
export type LookupState<T> = { kind: "idle" | "loading" | "notFound" } | { kind: "found"; value: T };

export function useDetail(providerId: string, type: ContentType, id: string, watchedIds: Set<string>) {
  const providers = useProviders((s) => s.providers);
  const ready = useAddonsReady();
  const preview = useRef<Content | undefined>(consumeDetailPreview(id));
  const [content, setContent] = useState<Content | null>(preview.current ?? null);
  const [similar, setSimilar] = useState<Content[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, setLoading] = useState(!preview.current);
  const [trailer, setTrailer] = useState<LookupState<string>>({ kind: "idle" });
  const [releaseDate, setReleaseDate] = useState<LookupState<string>>({ kind: "idle" });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setTrailer({ kind: "idle" });
    setReleaseDate({ kind: "idle" });
    if (!ready) return;
    // The addon the title came from, or (when it has since been removed or turned off) whichever addon is first, which still lists related titles.
    const provider = providers.find((p) => p.id === providerId) ?? providers[0];
    if (!provider) {
      setSimilar([]);
      if (!content) {
        setError("This addon is no longer installed.");
        setLoading(false);
      }
      return;
    }
    if (!content) setLoading(true);
    void (async () => {
      const detail = await loadDetails(providers, providerId, type, id);
      if (cancelled) return;
      if (!detail) {
        setSimilar([]);
        if (!content) setError("Couldn't load details for this title.");
        setLoading(false);
        return;
      }
      // A kids profile can't open a title in a hidden genre by its address either (others' own Blocked Genres only hide it from the lists).
      if (isKidsProfile() && isBlocked(detail, effectiveBlockedSet())) {
        setContent(null);
        setError("This title isn't available on a kids profile.");
        setLoading(false);
        return;
      }
      setContent(detail);
      setLoading(false);
      // Cinemeta sends cast names but no photos: ask this site's server (which holds the TMDB key) for them and fill them in. Quiet when off.
      if (/^tt\d+$/.test(detail.id) && (detail.cast.length === 0 || detail.cast.some((m) => !m.photoUrl))) {
        void api<{ cast: TmdbCastEntry[] }>(`/cast?imdbId=${encodeURIComponent(detail.id)}&type=${detail.type}`)
          .then((r) => !cancelled && r.cast.length > 0 && setContent((c) => (c && c.id === detail.id ? { ...c, cast: mergeCast(c.cast, r.cast) } : c)))
          .catch(() => undefined);
      }

      // Trailer + release date come from the existing API (it holds the TMDB key); both degrade quietly.
      setTrailer({ kind: "loading" });
      void fetchTrailerId(detail).then((id) => !cancelled && setTrailer(id ? { kind: "found", value: id } : { kind: "notFound" }));
      if (detail.type === "MOVIE") {
        setReleaseDate({ kind: "loading" });
        const q = new URLSearchParams({ title: detail.title });
        if (detail.year) q.set("year", String(detail.year));
        void api<{ releaseDate: string | null }>(`/user/release-date?${q}`)
          .then((r) => !cancelled && setReleaseDate(r.releaseDate ? { kind: "found", value: r.releaseDate } : { kind: "notFound" }))
          .catch(() => !cancelled && setReleaseDate({ kind: "notFound" }));
      } else setReleaseDate({ kind: "notFound" });

      // "More like this": TMDB's recommendations, by way of our server. Too few (or none, without its key): completed with the addon's own titles that share the most genres.
      const allowed = (list: Content[]) => withoutBlocked(distinctBy(list, (c) => c.id).filter((c) => c.id !== detail.id), effectiveBlockedSet());
      const recommended = /^tt\d+$/.test(detail.id)
        ? await api<{ items: GroupTitle[] }>(`/similar?imdbId=${detail.id}&type=${detail.type}`).then((r) => allowed(r.items.map((t) => fromListed(t, provider.id))), () => [])
        : [];
      if (cancelled) return;
      if (recommended.length) setSimilar(recommended.slice(0, MOST_SIMILAR));
      if (recommended.length >= ENOUGH_SIMILAR) return;
      try {
        const all: Content[] = [];
        for await (const batch of provider.getHomeSections()) all.push(...batch.flatMap((s) => s.items));
        if (cancelled) return;
        setSimilar(allowed([...recommended, ...closestByGenre(detail, all)]).slice(0, MOST_SIMILAR));
      } catch {
        if (!cancelled) setSimilar(recommended); // the row is optional
      }
    })();
    return () => {
      cancelled = true;
    };
    // `content` deliberately omitted — it is the preview we already have, not an input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providers, ready, providerId, type, id, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const state: DetailState = content ? { kind: "success", content: withWatched(content, watchedIds), similar: similar?.map((c) => withWatched(c, watchedIds)) ?? null } : error ? { kind: "error", message: error } : { kind: "loading" };
  return { state, trailer, releaseDate, reload };
}
