/** Runs only `atOnce` jobs at a time (and starts at most `burst.count` in any `burst.ms`), the rest in the order they came: how our server stays inside another service's limits. */
export function createQueue(atOnce: number, burst?: { count: number; ms: number }) {
  let running = 0;
  const waiting: Array<() => void> = [];
  const starts: number[] = [];

  async function room(): Promise<void> {
    if (!burst) return;
    for (;;) {
      const now = Date.now();
      while (starts.length && now - starts[0]! >= burst.ms) starts.shift();
      if (starts.length < burst.count) {
        starts.push(now);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, burst.ms - (now - starts[0]!)));
    }
  }

  return async function inTurn<T>(job: () => Promise<T>): Promise<T> {
    if (running >= atOnce) await new Promise<void>((resolve) => waiting.push(resolve));
    else running++;
    try {
      await room();
      return await job();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}

/** Keeps answers for `ttlMs` (the oldest go first when there are too many), and shares a lookup that is already under way. A failed one is not kept. */
export function createMemory<T>(ttlMs: number, maxEntries: number) {
  const cache = new Map<string, { at: number; value: T }>();
  const pending = new Map<string, Promise<T>>();
  return function remember(key: string, find: () => Promise<T>): Promise<T> {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ttlMs) return Promise.resolve(hit.value);
    let run = pending.get(key);
    if (!run) {
      run = find()
        .then((value) => {
          cache.delete(key);
          if (cache.size >= maxEntries) cache.delete(cache.keys().next().value!);
          cache.set(key, { at: Date.now(), value });
          return value;
        })
        .finally(() => pending.delete(key));
      pending.set(key, run);
    }
    return run;
  };
}
