import type { Content } from "../domain/types";
import { routes } from "../lib/routes";
import { useAuth } from "./auth";
import { findLastStreamId } from "./lastSource";

/** Where a poster leads: the Detail page, except a Continue Watching poster, which carries straight on (the player on the source it was watched on, or the source list the first time). */
export function useCardTarget(content: Content, continueWatching: boolean): string | undefined {
  const userId = useAuth((s) => s.user?.id);
  const providerId = content.providerId ?? "";
  if (!providerId) return undefined;
  if (!continueWatching) return routes.detail(providerId, content.type, content.id, content.title);
  const season = content.watchProgress?.seasonNumber ?? null;
  const episode = content.watchProgress?.episodeNumber ?? null;
  const last = userId ? findLastStreamId(userId, providerId, content.id, content.type, season, episode) : null;
  return last ? routes.player(providerId, content.type, content.id, season, episode, last) : routes.sources(providerId, content.type, content.id, season, episode);
}
