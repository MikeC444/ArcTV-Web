import { useMemo } from "react";
import { GENRE_OPTIONS } from "../../domain/genreOptions";
import { routes } from "../../lib/routes";
import { useBlockedSet } from "../../state/blockedGenres";
import { ScrollRow } from "./ScrollRow";
import { Surface } from "./Surface";

/** In the order they are shown; one the Movies page has no such genre for is left out. */
const TILES = ["Drama", "Crime", "Action", "Comedy", "Thriller", "Horror", "Sci-Fi", "Romance", "Animation", "Fantasy", "Mystery", "Family", "Documentary"];

/** The strip of dark genre tiles that peeks in under Home's featured card. Each opens Movies with that genre chosen. Genres the person has blocked are left out; phones do not show it. */
export function GenreTiles() {
  const blocked = useBlockedSet();
  const genres = useMemo(() => TILES.filter((g) => GENRE_OPTIONS.MOVIE.includes(g) && !blocked.has(g.toLowerCase())), [blocked]);
  if (genres.length === 0) return null;
  return (
    <section className="row row--genres" aria-label="Genres">
      <ScrollRow label="Genres" className="row__scroller hide-scroll" contentKey={genres.join(",")} centerOn=".gtile" role="list">
        {genres.map((genre) => (
          <div role="listitem" key={genre} className="gtile__slot">
            <Surface to={`${routes.movies}?genre=${encodeURIComponent(genre)}`} className="gtile" scale={1.04} ariaLabel={`${genre} movies`}>
              {genre}
            </Surface>
          </div>
        ))}
      </ScrollRow>
    </section>
  );
}
