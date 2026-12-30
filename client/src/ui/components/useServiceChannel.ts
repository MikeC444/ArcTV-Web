import { useCallback, useEffect, useRef, useState } from "react";
import { useProviders } from "../../domain/registry";
import { useAuth } from "../../state/auth";
import { useBlockedSet } from "../../state/blockedGenres";
import { useWatchedIds } from "../../state/hooks";
import { servicePreview, type PreviewAsk, type ServicePreview } from "../../state/servicePreview";

/** How long one title fades over the other (`.hero__channel` in screens.css has the same time). */
const FADE_MS = 260;

const savesData = () => (typeof navigator === "undefined" ? false : (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true);

/** One after another, so what is on the page never waits behind them; the returned function stops the queue. */
function oneByOne(services: readonly string[], work: (service: string) => Promise<unknown>): () => void {
  let stopped = false;
  void (async () => {
    for (const service of services) {
      if (stopped) return;
      await work(service);
    }
  })();
  return () => {
    stopped = true;
  };
}

export interface ServiceChannel {
  /** The service pointed at (its place in the bar is lit), whether or not its title is there yet. */
  active: string | null;
  /** The title on show, and below it the one it is fading over. */
  shown: ServicePreview | null;
  under: ServicePreview | null;
  /** `shown` is fading away, back to the featured titles. */
  leaving: boolean;
  /** Points at a service once `delayMs` have passed without another call; null goes back to the featured titles. */
  point(service: string | null, delayMs?: number): void;
  /** Takes back a `point` that is still waiting: one on a service, or the one back to the featured titles. */
  cancel(what: "service" | "leave"): void;
  /** Someone is on the card: get every service's title and picture ready. Until then nothing is asked for, so opening Home costs no more than without the bar. */
  warm(): void;
}

/** Which streaming service Home's featured card is showing (see HeroServices.tsx). */
export function useServiceChannel(services: readonly string[]): ServiceChannel {
  const providers = useProviders((s) => s.providers);
  const userId = useAuth((s) => s.user?.id) ?? "guest";
  const blocked = useBlockedSet();
  const watched = useWatchedIds();
  const ask = useRef<PreviewAsk>({ providers, userId, blocked, watched });
  ask.current = { providers, userId, blocked, watched };

  const [active, setActive] = useState<string | null>(null);
  const [shown, setShown] = useState<ServicePreview | null>(null);
  const [under, setUnder] = useState<ServicePreview | null>(null);
  const [leaving, setLeaving] = useState(false);
  const wanted = useRef<string | null>(null);
  const onShow = useRef<ServicePreview | null>(null);
  const waiting = useRef(0);
  const next = useRef<string | null | undefined>(undefined); // what `waiting` is for
  const fading = useRef(0);

  const show = useCallback((next: ServicePreview | null) => {
    const last = onShow.current;
    window.clearTimeout(fading.current);
    if (!next && !last) return;
    onShow.current = next;
    if (next) {
      setLeaving(false);
      setUnder(last && last.service !== next.service ? last : null);
      setShown(next);
      fading.current = window.setTimeout(() => setUnder(null), FADE_MS);
    } else {
      setLeaving(true);
      setUnder(null);
      fading.current = window.setTimeout(() => {
        setShown(null);
        setLeaving(false);
      }, FADE_MS);
    }
  }, []);

  const point = useCallback(
    (service: string | null, delayMs = 0) => {
      // already on it, or about to be: the mouse moving on over the same service does not start the wait again
      if (service !== null && delayMs > 0 && (next.current === service || (next.current === undefined && wanted.current === service))) return;
      window.clearTimeout(waiting.current);
      const go = () => {
        next.current = undefined;
        if (wanted.current === service) return;
        wanted.current = service;
        setActive(service);
        if (service === null) return show(null);
        // the picture on show stays until the next one is ready, so the card is never empty
        void servicePreview(ask.current, service).then((preview) => wanted.current === service && show(preview));
      };
      next.current = service;
      if (delayMs > 0) waiting.current = window.setTimeout(go, delayMs);
      else go();
    },
    [show],
  );
  const cancel = useCallback((what: "service" | "leave") => {
    if (next.current === undefined || (next.current === null) !== (what === "leave")) return;
    window.clearTimeout(waiting.current);
    next.current = undefined;
  }, []);

  useEffect(
    () => () => {
      wanted.current = null;
      window.clearTimeout(waiting.current);
      window.clearTimeout(fading.current);
    },
    [],
  );

  const key = services.join();
  // another profile, or a service switched off meanwhile: nothing of it stays on show
  useEffect(() => {
    if (wanted.current && !key.split(",").includes(wanted.current)) point(null);
  }, [key, point]);

  const stopWarming = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      stopWarming.current?.();
      stopWarming.current = null;
    },
    [key, providers, userId],
  );
  const warm = useCallback(() => {
    if (!key || stopWarming.current || savesData()) return;
    stopWarming.current = oneByOne(key.split(","), (service) => servicePreview(ask.current, service));
  }, [key]);

  return { active, shown, under, leaving, point, cancel, warm };
}
