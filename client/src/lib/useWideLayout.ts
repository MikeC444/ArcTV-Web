import { useSyncExternalStore } from "react";
import { useLayoutChoice } from "../state/layoutChoice";

/** The same width at which the CSS leaves the phone layout. */
const query = () => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia("(min-width: 721px)") : null);

const subscribe = (onChange: () => void) => {
  const media = query();
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
};

/** True on anything wider than a phone. */
export const useWideScreen = (): boolean => useSyncExternalStore(subscribe, () => query()?.matches ?? true, () => true);

/** True where the modern pages show: on anything wider than a phone, unless the person chose the original ones (Settings → Layout). */
export function useWideLayout(): boolean {
  const wide = useWideScreen();
  return useLayoutChoice((s) => s.choice) === "modern" && wide;
}
