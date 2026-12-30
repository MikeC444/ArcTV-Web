import { useLayoutEffect, useRef, type RefObject } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { navItems } from "./routes";

const FADE_MS = 280;
/** How far away the page starts: this much of its full size. */
const FROM = 0.94;
const EASE = "cubic-bezier(0.2, 0.7, 0.3, 1)";
const TABS = new Set(navItems(true, true).map((item) => item.to));

/** The parts of the page that come forward. Not what is fixed to the screen or laid behind the page (its light): moving what holds those would make them jump. */
function movingParts(main: HTMLElement): HTMLElement[] {
  const page = main.firstElementChild;
  if (!page) return [];
  return Array.from(page.children).filter((el): el is HTMLElement => el instanceof HTMLElement && !["fixed", "absolute"].includes(getComputedStyle(el).position));
}

/** The middle of the screen, seen from one part of the page: with the same point for all of them, the parts grow as one page. A new tab opens at its top. */
function middleOfScreen(part: HTMLElement): string {
  const box = part.getBoundingClientRect();
  return `${window.innerWidth / 2 - box.left}px ${window.innerHeight / 2 - (box.top + window.scrollY)}px`;
}

/** Brings the page in `main` forward, and what takes its place meanwhile (Home's grey shapes give way to Home) from as far as it has got. Returns what stops it. */
function bringForward(main: HTMLElement): () => void {
  const timing = { duration: FADE_MS, easing: EASE };
  const fade = main.animate([{ opacity: 0.3 }, { opacity: 1 }], timing); // not from nothing: a wholly black moment between two pages shows as a blink
  const running = [fade];
  const moving = new WeakSet<HTMLElement>();
  const move = () => {
    const parts = movingParts(main).filter((part) => !moving.has(part));
    const origins = parts.map(middleOfScreen); // all measured first: a part that has begun to move measures differently
    parts.forEach((part, i) => {
      moving.add(part);
      const transformOrigin = origins[i]!;
      const animation = part.animate([{ transform: `scale(${FROM})`, transformOrigin }, { transform: "none", transformOrigin }], timing);
      if (fade.currentTime) animation.currentTime = fade.currentTime;
      running.push(animation);
    });
  };
  move();
  const observer = new MutationObserver(move);
  observer.observe(main, { childList: true });
  fade.onfinish = () => observer.disconnect();
  return () => {
    observer.disconnect();
    running.forEach((animation) => animation.cancel());
  };
}

/**
 * Going to another tab of the menu: the page comes from the background to the front (it fades in while it grows to its full size), while the menu (outside
 * `main`) stays as it is. Only opacity and transform move.
 * Not the first page, not Back and Forward (they return to a place that should be there at once), and nothing with reduced motion.
 */
export function useTabTransition(main: RefObject<HTMLElement | null>): void {
  const { pathname } = useLocation();
  const type = useNavigationType();
  const last = useRef(pathname);
  const stop = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    stop.current?.();
    stop.current = null;
    const el = main.current;
    if (!el || typeof el.animate !== "function" || type === "POP" || !TABS.has(pathname)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    stop.current = bringForward(el);
  }, [pathname, type, main]);
  useLayoutEffect(() => () => stop.current?.(), []);
}
