import { MdBugReport, MdDashboard, MdDownload, MdExtension, MdGroups, MdPlayCircle, MdSearch, MdSystemUpdate } from "react-icons/md";
import { VIEWS, type ViewId } from "./views";

const ICONS: Record<ViewId, JSX.Element> = {
  overview: <MdDashboard />,
  watching: <MdPlayCircle />,
  users: <MdGroups />,
  downloads: <MdDownload />,
  addons: <MdExtension />,
  versions: <MdSystemUpdate />,
  crashes: <MdBugReport />,
};

/** The floating bar of views at the bottom: the one on screen is white and named, the others show their name when pointed at. Search is at its end. */
export function Dock({ view, onGo, onSearch }: { view: ViewId; onGo(view: ViewId): void; onSearch(): void }) {
  return (
    <nav className="dash__dock" aria-label="Dashboard views">
      {VIEWS.map((v) => (
        <button key={v.id} type="button" className="dash__di" aria-label={v.label} aria-current={view === v.id ? "page" : undefined} onClick={() => onGo(v.id)}>
          {ICONS[v.id]}
          <span aria-hidden="true">{v.label}</span>
        </button>
      ))}
      <i className="dash__dockline" aria-hidden="true" />
      <button type="button" className="dash__di" onClick={onSearch} aria-label="Search users or jump to a view">
        <MdSearch />
        <span aria-hidden="true">Search</span>
      </button>
    </nav>
  );
}
