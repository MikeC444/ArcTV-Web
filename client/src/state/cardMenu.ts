import { create } from "zustand";
import type { Content } from "../domain/types";

interface CardMenuState {
  target: Content | null;
  origin: HTMLElement | null;
  /** The poster it was opened from; on anything wider than a phone the menu opens beside it. */
  anchor: HTMLElement | null;
  /** `from`: the poster, or anything on its card. */
  open(content: Content, from?: Element | null): void;
  close(): void;
}

/** CardActionsMenuState — the app-wide long-press menu, so every card everywhere offers it with zero extra plumbing. */
export const useCardMenu = create<CardMenuState>((set, get) => ({
  target: null,
  origin: null,
  anchor: null,
  open(content, from) {
    set({ target: content, anchor: from?.closest(".card")?.querySelector<HTMLElement>(".card__surface") ?? null, origin: document.activeElement instanceof HTMLElement ? document.activeElement : null });
  },
  close() {
    const { origin } = get();
    set({ target: null, origin: null, anchor: null });
    // return focus to the card the menu was opened from (keyboard users) — pointer users don't need it
    if (origin && document.documentElement.dataset.modality === "keyboard") requestAnimationFrame(() => origin.focus({ preventScroll: true }));
  },
}));
