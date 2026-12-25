import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { MdAccountCircle, MdArrowBack, MdArrowForward, MdLock, MdLogout, MdPrivacyTip, MdSwitchAccount } from "react-icons/md";
import { useLocation, useNavigate } from "react-router-dom";
import { PRIVACY_URL } from "../../domain/links";
import { avatarById } from "../../domain/profiles";
import { formatDuration } from "../../domain/stats";
import { routes } from "../../lib/routes";
import { useAuth } from "../../state/auth";
import { usePlus } from "../../state/plus";
import { useHasPlus } from "../../state/plusAccess";
import { activeProfileOf, useProfiles } from "../../state/profiles";
import { signOutAndWipe } from "../../state/sync";
import { useWatchStats } from "../../state/watchStats";
import { ArcButton, IconButton } from "./Buttons";
import { ProfileAvatar } from "./ProfileAvatar";
import { Surface } from "./Surface";

/** Settings in the modern layout: a banner with who is watching and a tile for every page (SettingsHub), and those pages, each with an arrow back to the tiles (SettingsPage). */

export type SettingsTab = NonNullable<Parameters<typeof routes.settings>[0]>;

export interface SettingsTile {
  id: SettingsTab;
  icon: ReactNode;
  title: string;
  /** What it is set to now, or what it is for. */
  value: string;
  locked?: boolean;
}

/** Marks a page opened from the tiles, so its arrow goes back to them rather than adding a step to the browser's history. */
const FROM_TILES = { fromTiles: true };
/** The tile opened last: the one a keyboard returns to. */
let lastOpened: SettingsTab = "plus";

const useWatcher = () => useProfiles((s) => (s.supported ? activeProfileOf(s) : undefined));

/** The page, lit by the colour behind the profile picture. */
function Shell({ children }: { children: ReactNode }) {
  const profile = useWatcher();
  const tone = profile ? avatarById(profile.avatar).tone : null;
  const warm = tone !== null && parseInt(tone.slice(1, 3), 16) > 200; // yellows and oranges keep their hue: turned like the others they would go brick red
  return (
    <div className="wallpage setpage" style={tone ? ({ "--tone": tone, ...(warm ? { "--turn": 6 } : {}) } as CSSProperties) : undefined}>
      <div className="setpage__light" aria-hidden="true" />
      {children}
    </div>
  );
}

/** A page of Settings: an arrow back, its name, and its settings. */
export function SettingsPage({ title, subtitle, backLabel = "Back to Settings", backTo = routes.settings(), children }: { title: string; subtitle?: string; backLabel?: string; backTo?: string; children: ReactNode }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const back = () => ((state as Partial<typeof FROM_TILES> | null)?.fromTiles ? navigate(-1) : navigate(backTo));
  return (
    <Shell>
      <h1 className="sr-only">Settings</h1>
      <div className="setpage__column">
        <header className="setpage__head">
          <IconButton icon={<MdArrowBack />} label={backLabel} clickSound="back" onClick={back} />
          <div>
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
        </header>
        {children}
      </div>
    </Shell>
  );
}

export function SettingsHub({ tiles }: { tiles: SettingsTile[] }) {
  const navigate = useNavigate();
  const plus = useHasPlus();
  const profileId = useWatcher()?.id ?? null;
  const stats = useWatchStats(plus, profileId);
  const month = stats.kind === "ready" && stats.stats.last30DaysMs > 0 ? `${formatDuration(stats.stats.last30DaysMs)} in the last 30 days` : null;
  useEffect(() => {
    document.title = "Settings · Arc TV";
  }, []);
  const open = (id: SettingsTab) => {
    lastOpened = id;
    navigate(routes.settings(id), { state: FROM_TILES });
  };
  return (
    <Shell>
      <h1 className="sr-only">Settings</h1>
      <Banner month={month} onAccount={() => navigate(routes.settings("account"), { state: FROM_TILES })} />
      <nav aria-label="Settings categories">
        <ul className="settiles">
          {tiles.map((tile) => (
            <li key={tile.id}>
              <Surface className="settile" scale={1.025} borderColor="#fff" onClick={() => open(tile.id)} disabled={tile.locked} ariaLabel={tile.locked ? `${tile.title}, only for ArcTV Plus` : undefined} dataAttrs={{ autofocus: tile.id === lastOpened, locked: tile.locked === true }}>
                <span className="settile__icon" aria-hidden="true">{tile.icon}</span>
                <span className="settile__mark" aria-hidden="true">{tile.locked ? <MdLock /> : <MdArrowForward />}</span>
                <span className="settile__name">{tile.title}</span>
                <span className="settile__value">{tile.id === "stats" && month ? month : tile.value}</span>
              </Surface>
            </li>
          ))}
          <li>
            <a className="tvs settile" style={{ "--tvs-scale": "1.025", "--tvs-border": "#fff" } as CSSProperties} href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">
              <span className="settile__icon" aria-hidden="true"><MdPrivacyTip /></span>
              <span className="settile__mark" aria-hidden="true"><MdArrowForward /></span>
              <span className="settile__name">Privacy</span>
              <span className="settile__value">How your data is used</span>
            </a>
          </li>
        </ul>
      </nav>
    </Shell>
  );
}

/** Who is watching, on a card in the colour of their picture. */
function Banner({ month, onAccount }: { month: string | null; onAccount: () => void }) {
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const profile = useWatcher();
  const { active, plan, paywall } = usePlus();
  const picture = profile ? avatarById(profile.avatar).src : null;
  const [leaving, setLeaving] = useState(false);
  const planName = active ? `ArcTV Plus${!paywall ? ", early access" : plan && plan !== "early_access" ? `, ${plan}` : ""}` : paywall ? "Free plan" : null;
  return (
    <section className="setbanner" aria-label="Your profile">
      {picture ? <img className="setbanner__ghost" src={picture} alt="" draggable={false} /> : null}
      <div className="setbanner__avatar">{profile ? <ProfileAvatar avatar={profile.avatar} /> : <MdAccountCircle aria-hidden="true" />}</div>
      <div className="setbanner__text">
        <h2 className="clamp-1">{profile?.name ?? user?.displayName ?? user?.email}</h2>
        <p>{[planName, month].filter(Boolean).join(" · ") || user?.email}</p>
        <div className="setbanner__actions">
          {profile ? <ArcButton text="Switch profile" icon={<MdSwitchAccount />} variant="light" onClick={() => navigate(routes.profiles, { state: { from: routes.settings() } })} /> : null}
          <ArcButton text="Account" icon={<MdAccountCircle />} onClick={onAccount} />
          <ArcButton
            text={leaving ? "Signing Out…" : "Sign Out"}
            icon={<MdLogout />}
            disabled={leaving}
            onClick={() => {
              setLeaving(true);
              void signOutAndWipe();
            }}
          />
        </div>
      </div>
    </section>
  );
}
