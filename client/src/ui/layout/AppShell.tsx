import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { getModality } from "../../lib/modality";
import { isDetailPath } from "../../lib/routes";
import { useScrollMemory } from "../../lib/scrollMemory";
import { useTabTransition } from "../../lib/tabTransition";
import { CardActionsMenu } from "../components/CardActionsMenu";
import { AndroidAppPromo } from "../components/AndroidAppPromo";
import { MacAppPromo } from "../components/MacAppPromo";
import { WindowsAppPromo } from "../components/WindowsAppPromo";
import { PlusInviteHost, PlusPromo, PlusWelcome } from "../components/PlusPromo";
import { OfflineBanner } from "../components/OfflineBanner";
import { TopNav } from "../components/TopNav";

/** Moves focus to the primary control of a freshly opened screen — but only for keyboard/remote-style users. */
function useRouteFocus() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (getModality() !== "keyboard") return;
    const timer = window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>('[data-autofocus="true"]') ?? document.querySelector<HTMLElement>('.navitem[data-selected="true"]');
      target?.focus({ preventScroll: true });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [pathname]);
}

export function AppShell() {
  const { pathname } = useLocation();
  useRouteFocus();
  useScrollMemory();
  const main = useRef<HTMLElement>(null);
  useTabTransition(main);
  const overHero = pathname === "/" || isDetailPath(pathname);
  const fullScreen = pathname.startsWith("/sources") || pathname.startsWith("/admin"); // like the TV's SourcesScreen: its own back arrow, no top navigation (the developer dashboard has its own bar of views)
  return (
    <>
      <a data-spatial="skip" className="skip-link" href="#main">
        Skip to content
      </a>
      {fullScreen ? null : <TopNav transparent={overHero} />}
      <main ref={main} id="main" tabIndex={-1} style={{ outline: "none" }}>
        <Outlet />
      </main>
      <OfflineBanner />
      <CardActionsMenu />
      <PlusInviteHost />
      <PlusPromo enabled={pathname === "/"} />
      <PlusWelcome enabled={pathname === "/"} />
      <MacAppPromo enabled={pathname === "/"} />
      <WindowsAppPromo enabled={pathname === "/"} />
      <AndroidAppPromo enabled={pathname === "/"} />
    </>
  );
}
