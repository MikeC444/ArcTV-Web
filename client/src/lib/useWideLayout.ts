import { useSyncExternalStore } from "react";

/** The same width at which the CSS leaves the phone layout. */
const query = () => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia("(min-width: 721px)") : null);

const subscribe = (onChange: () => void) => {
  const media = query();
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
};

/** True on anything wider than a phone; for the few places where the order of the page differs, not only its look. */
export const useWideLayout = (): boolean => useSyncExternalStore(subscribe, () => query()?.matches ?? true, () => true);
