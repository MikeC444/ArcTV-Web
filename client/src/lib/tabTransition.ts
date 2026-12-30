import { useLayoutEffect, useRef, type RefObject } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { navItems } from "./routes";

const FADE_MS = 220;
const EASE = "cubic-bezier(0.2, 0.7, 0.3, 1)";
const TABS = new Set(navItems(true, true).map((item) => item.to));

/** The parts of the page that rise. Not what is fixed to the screen or laid behind the page (its light): moving what holds those would make them jump. */
function risingParts(main: HTMLElement): HTMLElement[] {
  const page = main.firstElementChild;
  if (!page) return [];
  return Array.from(page.children).filter((el): el is HTMLElement => el instanceof HTMLElement && !["fixed", "absolute"].includes(getComputedStyle(el).position));
}

/**
 * Going to another tab of the menu: the page fades in and rises a little, while the menu (outside `main`) stays as it is. Only opacity and transform move.
 * Not the first page, not Back and Forward (they return to a place that should be there at once), and nothing with reduced motion.
 */
export function useTabTransition(main: RefObject<HTMLElement | null>): void {
  const { pathname } = useLocation();
  const type = useNavigationType();
  const last = useRef(pathname);
  const running = useRef<Animation[]>([]);
  useLayoutEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    running.current.forEach((animation) => animation.cancel());
    running.current = [];
    const el = main.current;
    if (!el || typeof el.animate !== "function" || type === "POP" || !TABS.has(pathname)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timing = { duration: FADE_MS, easing: EASE };
    running.current = [
      el.animate([{ opacity: 0 }, { opacity: 1 }], timing),
      ...risingParts(el).map((part) => part.animate([{ transform: "translateY(12px)" }, { transform: "none" }], timing)),
    ];
  }, [pathname, type, main]);
}
