import { create } from "zustand";
import { readPlayerPrefs, writePlayerPrefs } from "./playerPrefs";

interface TrailerAutoplayState {
  /** Settings → Home Rows → Autoplay trailers. Kept on this device only. */
  enabled: boolean;
  /** The person turned the sound on. Kept for this visit only: a browser lets a video start with sound only after a click on the page. */
  sound: boolean;
  setEnabled(enabled: boolean): void;
  setSound(sound: boolean): void;
}

export const useTrailerAutoplay = create<TrailerAutoplayState>((set) => ({
  enabled: readPlayerPrefs().autoplayTrailers,
  sound: false,
  setEnabled(enabled) {
    writePlayerPrefs({ autoplayTrailers: enabled });
    set({ enabled });
  },
  setSound: (sound) => set({ sound }),
}));

/** Nothing plays by itself for someone whose device asks for reduced motion or to save data. */
export function autoplayWelcome(): boolean {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
  return (navigator as { connection?: { saveData?: boolean } }).connection?.saveData !== true;
}
