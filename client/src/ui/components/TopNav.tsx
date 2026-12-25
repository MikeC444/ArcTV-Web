import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { MdAnimation, MdArrowDropDown, MdHome, MdLiveTv, MdMovie, MdOutlineBookmarkBorder, MdSearch, MdSettings, MdTv } from "react-icons/md";
import { isDetailPath, NAV_ITEMS, navItems, routes } from "../../lib/routes";
import { useHasAnime, useHasLiveTv } from "../../state/hooks";
import { useWideLayout } from "../../lib/useWideLayout";
import { useAuth } from "../../state/auth";
import { activeProfileOf, useProfiles } from "../../state/profiles";
import { ProfileAvatar } from "./ProfileAvatar";
import { ArcLogo } from "./Logo";
import { Surface } from "./Surface";

/** Which nav item a path belongs to (Detail counts as Home, like the TV app). */
export function selectedNavIndex(pathname: string, items: ReadonlyArray<{ readonly to: string }> = NAV_ITEMS): number {
  if (pathname === "/" || isDetailPath(pathname)) return 0;
  const found = items.findIndex((item, i) => i > 0 && (pathname === item.to || pathname.startsWith(`${item.to}/`)));
  return found < 0 ? 0 : found;
}

/** Phones get a bottom tab bar (like the big streaming apps) instead of the scrolling text links; Settings moves to a gear beside the logo. */
const TABS = [
  { label: "Home", to: "/", icon: MdHome },
  { label: "Movies", to: "/movies", icon: MdMovie },
  { label: "TV Shows", to: "/tv", icon: MdTv },
  { label: "Search", to: "/search", icon: MdSearch },
  { label: "My List", to: "/my-list", icon: MdOutlineBookmarkBorder },
] as const;

const ANIME_TAB = { label: "Anime", to: "/anime", icon: MdAnimation } as const;
const LIVE_TAB = { label: "Live TV", to: "/live", icon: MdLiveTv } as const;

/**
 * The white pill on the current link. It lies over the links and carries a black copy of each of them, held still while the pill moves, so a name turns
 * black exactly where the white has reached it. It is one element that slides from link to link, so it is placed by hand: gliding when the page changes,
 * and at once when the bar itself changes under it (the window resized, a font arrived, a link was added).
 */
function useSlidingPill(selectedTo: string | undefined, links: string) {
  const nav = useRef<HTMLElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const last = useRef<{ to?: string; at: string }>({ at: "" });
  useLayoutEffect(() => {
    const bar = nav.current;
    const el = pill.current;
    if (!bar || !el) {
      last.current = { at: "" }; // the original layout has no pill; the next one starts afresh
      return undefined;
    }
    const place = () => {
      const link = bar.querySelector<HTMLElement>('.navitem[data-selected="true"]');
      const box = (of: HTMLElement) => `${of.offsetLeft} ${of.offsetTop} ${of.offsetWidth} ${of.offsetHeight}`;
      const items = Array.from(bar.querySelectorAll<HTMLElement>(".navitem"));
      const copies = el.firstElementChild as HTMLElement;
      items.forEach((of, i) => {
        const copy = copies.children[i] as HTMLElement | undefined;
        if (copy) Object.assign(copy.style, { left: `${of.offsetLeft}px`, top: `${of.offsetTop}px`, width: `${of.offsetWidth}px`, height: `${of.offsetHeight}px` });
      });
      const at = link ? box(link) : "";
      if (at === last.current.at) return;
      const slide = last.current.at !== "" && at !== "" && last.current.to !== selectedTo;
      last.current = { to: selectedTo, at };
      el.hidden = !link;
      if (!link) return;
      el.dataset.slide = String(slide);
      el.style.width = `${link.offsetWidth}px`;
      el.style.height = `${link.offsetHeight}px`;
      el.style.transform = `translate(${link.offsetLeft}px, ${link.offsetTop}px)`;
      copies.style.transform = `translate(${-link.offsetLeft}px, ${-link.offsetTop}px)`;
    };
    place();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(place);
    observer.observe(bar);
    bar.querySelectorAll(".navitem").forEach((link) => observer.observe(link));
    return () => observer.disconnect();
  }, [selectedTo, links]);
  return { nav, pill };
}

/**
 * ui/home/TopNavBar.kt — who is watching, the links and the logo over a fade scrim (translucent over Home's hero). The original layout (Settings → Layout)
 * and phones have the logo first, every link as a word and who is watching last.
 */
export function TopNav({ transparent = false }: { transparent?: boolean }) {
  const { pathname } = useLocation();
  const hasAnime = useHasAnime();
  const hasLiveTv = useHasLiveTv();
  const navList = navItems(hasAnime, hasLiveTv);
  const selected = selectedNavIndex(pathname, navList);
  // The bar slides away while scrolling down and comes back on scroll up (or at the top) (or when it takes keyboard / remote focus).
  const [scrolled, setScrolled] = useState(false);
  const [atTop, setAtTop] = useState(true);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      setAtTop(y <= 40);
      if (y <= 40) setScrolled(false);
      else if (y > last + 4) setScrolled(true); // scrolling down hides the bar
      else if (y < last - 4) setScrolled(false); // scrolling up brings it back
      last = y;
    };
    // Moving the mouse up to where the bar was brings it back.
    const onMove = (e: MouseEvent) => {
      if (e.clientY <= 60) setScrolled(false);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("mousemove", onMove);
    };
  }, [pathname]);
  const guest = useAuth((s) => s.status !== "signedIn");
  // Without an account the Settings link becomes "Sign In" (and Settings itself is unreachable).
  // A kids profile has no Settings (addons, sign-out and the Plus page stay with the adults): its nav ends at My List.
  // Everyone sees who is watching; without Plus that is the account's own profile, and the chip opens the Profiles screen where more can be added.
  const profile = useProfiles((s) => (s.supported ? activeProfileOf(s) : undefined));
  const kids = profile?.kind === "kids";
  const items = guest ? navList.map((item) => (item.to === "/settings" ? { label: "Sign In", to: routes.auth } : item)) : kids ? navList.filter((item) => item.to !== "/settings" && item.to !== "/live") : navList;
  const modern = useWideLayout();
  // the same on every page: who is watching at the left, search as an icon before the links, the logo at the right
  const ordered = !modern ? items : [...items.filter((item) => item.to === routes.search), ...items.filter((item) => item.to !== routes.search)];
  const { nav, pill } = useSlidingPill(navList[selected]?.to, modern ? ordered.map((item) => item.label).join() : "");
  const logo = (
    <Link to="/" className="topnav__logo tvs" aria-label="Arc TV — Home" style={{ ["--tvs-radius" as string]: "6px", ["--tvs-border" as string]: "var(--text)" }}>
      <ArcLogo size="1em" />
    </Link>
  );
  const profileLink = !guest && profile ? (
    <Link to={routes.profiles} state={{ from: pathname }} className="topnav__profile" aria-label={`${profile.name} — switch profile`} title="Switch profile">
      <span className="topnav__profileavatar">
        <ProfileAvatar avatar={profile.avatar} />
      </span>
      <span className="topnav__profilename">{profile.name}</span>
      <MdArrowDropDown className="topnav__profilecaret" aria-hidden="true" />
    </Link>
  ) : null;
  return (
    <header className={modern ? "topnav topnav--modern" : "topnav"} data-transparent={transparent} data-top={atTop} data-scrolled={scrolled} role="banner">
      {modern ? profileLink : logo}
      <nav ref={nav} className="topnav__items hide-scroll" aria-label="Primary">
        {ordered.map((item) => {
          const active = item.to === navList[selected]?.to;
          const asIcon = modern && item.to === routes.search;
          return (
            <Surface key={item.label} to={item.to} className="navitem" instantBorder noShadow borderColor="var(--text)" ariaLabel={asIcon ? item.label : undefined} ariaCurrent={active ? "page" : undefined} dataAttrs={{ selected: active, icon: asIcon || undefined, label: asIcon ? undefined : item.label }}>
              {asIcon ? <MdSearch aria-hidden="true" /> : item.label}
            </Surface>
          );
        })}
        {modern ? (
          <span ref={pill} className="topnav__pill" aria-hidden="true" hidden>
            <span className="topnav__copies">
              {ordered.map((item) => (
                <span key={item.label}>{item.to === routes.search ? <MdSearch /> : item.label}</span>
              ))}
            </span>
          </span>
        ) : null}
      </nav>
      {guest ? (
        <Link to={routes.auth} state={{ from: pathname }} className="topnav__signin">
          Sign In
        </Link>
      ) : kids ? null : (
        <Link to="/settings" className="topnav__gear" aria-label="Settings" aria-current={navList[selected]?.to === "/settings" ? "page" : undefined}>
          <MdSettings aria-hidden="true" />
        </Link>
      )}
      {modern ? logo : profileLink}
      <nav className="tabbar" aria-label="Primary">
        {[...TABS.slice(0, 3), ...(hasAnime ? [ANIME_TAB] : []), ...(hasLiveTv && !kids ? [LIVE_TAB] : []), ...TABS.slice(3)].map((tab) => {
          const active = navList[selected]?.to === tab.to;
          return (
            <Link key={tab.label} to={tab.to} className="tabbar__item" aria-current={active ? "page" : undefined} data-selected={active}>
              <tab.icon aria-hidden="true" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
