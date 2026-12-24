import { useEffect, useState } from "react";
import { activeProviders, useProviders } from "../domain/registry";
import { loadDetails } from "../domain/detailSource";
import type { Content, ContentType } from "../domain/types";

const done = new Map<string, Content | null>();
const inFlight = new Map<string, Promise<Content | null>>();
const keyOf = (type: ContentType, id: string) => `${type}|${id}`;

/**
 * A title's details, looked up through the same addons as its Detail page. Rows and Continue Watching entries carry only part of them (no logo,
 * no seasons, sometimes no description), so a card asks once per title for the session; parallel asks share one request and a failed ask is not remembered.
 */
export function fetchTitleDetails(providerId: string, type: ContentType, id: string): Promise<Content | null> {
  const key = keyOf(type, id);
  if (done.has(key)) return Promise.resolve(done.get(key) ?? null);
  const pending = inFlight.get(key);
  if (pending) return pending;
  const providers = activeProviders();
  if (providers.length === 0) return Promise.resolve(null); // the addons are not loaded yet: nothing is remembered, the card asks again when they are
  const request = loadDetails(providers, providerId, type, id)
    .then((detail) => {
      done.set(key, detail);
      return detail;
    })
    .catch(() => null)
    .finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
}

/** A title's logo picture (its name set in its own lettering), from those details. */
export const fetchTitleLogo = (providerId: string, type: ContentType, id: string): Promise<string | null> => fetchTitleDetails(providerId, type, id).then((detail) => detail?.logoUrl ?? null);

type TitleRef = { id: string; type: ContentType; providerId?: string | null };

/** A title's looked-up details once `enabled`. Null while unknown. */
export function useTitleDetails(content: TitleRef, enabled: boolean): Content | null {
  const [found, setFound] = useState<Content | null>(() => done.get(keyOf(content.type, content.id)) ?? null);
  const providerId = content.providerId ?? "";
  const installed = useProviders((s) => s.providers.length);
  useEffect(() => {
    if (!enabled || !providerId) return;
    let live = true;
    void fetchTitleDetails(providerId, content.type, content.id).then((detail) => live && setFound(detail));
    return () => {
      live = false;
    };
  }, [enabled, content.type, content.id, providerId, installed]);
  return found;
}

/** The logo to show for a title: the one it already has, else the looked-up one once `enabled`. Null while unknown or when it has none. */
export function useTitleLogo(content: TitleRef & { logoUrl?: string | null }, enabled: boolean): string | null {
  const found = useTitleDetails(content, enabled && !content.logoUrl);
  return content.logoUrl ?? found?.logoUrl ?? null;
}
