import { create } from "zustand";
import { globalKey, readJson, writeJson } from "./persist";

export type LayoutChoice = "modern" | "original";

const KEY = globalKey("layout");

interface LayoutChoiceState {
  choice: LayoutChoice;
  setChoice(choice: LayoutChoice): void;
}

/** Settings → Layout: the modern pages, or the ones ArcTV had before them. Kept on this device only; phones have one layout, whatever it says (see lib/useWideLayout.ts). */
export const useLayoutChoice = create<LayoutChoiceState>((set) => ({
  choice: readJson<unknown>(KEY, null) === "original" ? "original" : "modern",
  setChoice(choice) {
    writeJson(KEY, choice);
    set({ choice });
  },
}));
