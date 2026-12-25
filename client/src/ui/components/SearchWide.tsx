import { useMemo } from "react";
import { MdClose, MdHistory } from "react-icons/md";
import { Link } from "react-router-dom";
import { streamingServiceById } from "../../domain/streamingServices";
import type { Content } from "../../domain/types";
import { routes } from "../../lib/routes";
import { useCardTarget } from "../../state/cardTarget";
import { CONTINUE_WATCHING_ROW_ID, useHome } from "../../state/homeData";
import { useVisibleStreamingServices } from "../../state/hooks";
import { stashDetailPreview } from "../../state/pendingDetail";
import { useRecentSearches } from "../../state/recentSearches";
import { nameOf, WideTiles, WideTilesSkeleton } from "./WideTiles";

/* The Search page on anything wider than a phone: the field with a list of names under it at the left, a wall of landscape pictures at the right. */

const NAMES = 10;
const RECENTS = 5;
const IDEAS = 24;

/** The names of the first results. Pointing at one lights up its picture, and the other way round. */
export function SearchNames({ items, active, onActive }: { items: Content[]; active: string | null; onActive: (id: string | null) => void }) {
  const names = items.slice(0, NAMES);
  return (
    <ul className="snames" aria-label="Matching titles">
      {names.map((content) => (
        <li key={content.id}>
          <SearchName content={content} showYear={names.some((other) => other !== content && other.title.toLowerCase() === content.title.toLowerCase())} active={active === content.id} onActive={onActive} />
        </li>
      ))}
    </ul>
  );
}

function SearchName({ content, showYear, active, onActive }: { content: Content; showYear: boolean; active: boolean; onActive: (id: string | null) => void }) {
  const target = useCardTarget(content, false);
  if (!target) return null;
  return (
    <Link className="snames__item" to={target} data-active={active || undefined} aria-label={nameOf(content)} onClick={() => stashDetailPreview(content)} onPointerEnter={() => onActive(content.id)} onPointerLeave={() => onActive(null)} onFocus={(e) => e.target.matches(":focus-visible") && onActive(content.id)} onBlur={() => onActive(null)}>
      <span className="ellipsis">{content.title}</span>
      {showYear && content.year ? <small>{content.year}</small> : null}
    </Link>
  );
}

/** Before anything is typed: the last searches, then the streaming services an addon has titles for. */
export function SearchStart({ onSearch }: { onSearch: (term: string) => void }) {
  const recents = useRecentSearches((s) => s.items);
  const services = useVisibleStreamingServices();
  return (
    <>
      {recents.length ? (
        <section aria-labelledby="recent-title">
          <div className="snames__head">
            <h2 id="recent-title">Recent</h2>
            <button type="button" aria-label="Clear recent searches" onClick={() => useRecentSearches.getState().clear()}>Clear</button>
          </div>
          <ul className="snames">
            {recents.slice(0, RECENTS).map((term) => (
              <li key={term} className="snames__recent">
                <button type="button" className="snames__item" onClick={() => onSearch(term)}>
                  <MdHistory aria-hidden="true" />
                  <span className="ellipsis">{term}</span>
                </button>
                <button type="button" className="snames__remove" aria-label={`Remove ${term} from recent searches`} onClick={() => useRecentSearches.getState().remove(term)}>
                  <MdClose aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {services.length ? (
        <section aria-labelledby="browse-title">
          <div className="snames__head">
            <h2 id="browse-title">Browse</h2>
          </div>
          <ul className="snames">
            {services.map((id) => (
              <li key={id}>
                <Link className="snames__item" to={routes.streaming(id)} aria-label={`${streamingServiceById(id)?.name ?? id} titles`}>
                  <span className="ellipsis">{streamingServiceById(id)?.name ?? id}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** What there is to look at before anything is typed, or when nothing was found: Home's Popular row (its first one if there is none by that name). */
export function SearchIdeas(props: { active: string | null; onActive: (id: string | null) => void }) {
  const { state } = useHome();
  const row = useMemo(() => {
    const rows = state.kind === "success" ? state.sections.filter((s) => s.id !== CONTINUE_WATCHING_ROW_ID && s.items.length > 0) : [];
    return rows.find((s) => /^popular\b/i.test(s.title)) ?? rows[0];
  }, [state]);
  const items = useMemo(() => row?.items.slice(0, IDEAS) ?? [], [row]);
  if (!row) return state.kind === "loading" ? <WideTilesSkeleton /> : null;
  return <WideTiles title={/^popular$/i.test(row.title) ? "Popular right now" : row.title} items={items} {...props} />;
}
