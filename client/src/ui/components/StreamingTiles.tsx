import type { CSSProperties, PointerEvent } from "react";
import { streamingServiceById } from "../../domain/streamingServices";
import { routes } from "../../lib/routes";
import { useVisibleStreamingServices } from "../../state/hooks";
import { Surface } from "./Surface";
import { ScrollRow } from "./ScrollRow";
import { BRAND, LOGOS } from "./serviceBrand";

/** The light beneath a tile, as the two colours the CSS reads: the full one (hover and focus) and the quiet one (at rest). */
function glowStyle(id: string): CSSProperties | undefined {
  const brand = BRAND[id];
  if (!brand?.glow) return undefined;
  const rgb = brand.glow.join(", ");
  return { "--svc-glow": `rgba(${rgb}, ${brand.hover ?? 0.5})`, "--svc-glow-rest": `rgba(${rgb}, ${brand.rest ?? 0.15})` } as CSSProperties;
}

/**
 * How the tiles look: "glass" (rounded 3D glass slabs with a coloured glow and a pointer tilt) or "flat" (the earlier look: a flat panel in the service's
 * colour). Change this one word to go back; the CSS for both is in `components.css`.
 */
const TILE_STYLE: "glass" | "flat" = "glass";

/** Tips a hovered tile toward the pointer from the moment it enters (not only once it moves), and moves the spot of light with it (the CSS reads these; nothing tilts with reduced motion or on touch). */
function tiltToward(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType !== "mouse") return;
  const surface = event.currentTarget.querySelector<HTMLElement>(".card__surface");
  if (!surface) return;
  const box = surface.getBoundingClientRect();
  const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
  const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
  surface.style.setProperty("--tilt-x", `${((0.5 - y) * 12).toFixed(1)}deg`);
  surface.style.setProperty("--tilt-y", `${((x - 0.5) * 14).toFixed(1)}deg`);
  surface.style.setProperty("--glare-x", `${(x * 100).toFixed(0)}%`);
  surface.style.setProperty("--glare-y", `${(y * 100).toFixed(0)}%`);
}
function resetTilt(event: PointerEvent<HTMLDivElement>) {
  const surface = event.currentTarget.querySelector<HTMLElement>(".card__surface");
  for (const name of ["--tilt-x", "--tilt-y", "--glare-x", "--glare-y"]) surface?.style.removeProperty(name);
}

/**
 * Home's "Streaming services" row, shown only while an installed addon has a catalogue for at least one service the person has not turned off
 * (Settings → Home Rows). On a phone, and in the original layout, the tiles are the size and shape of a Continue Watching card, with the logo where the
 * picture would be; on anything wider they are the strip of boxes right under the featured card (see `screens.css`).
 */
export function StreamingTiles() {
  const services = useVisibleStreamingServices();
  if (services.length === 0) return null;
  return (
    <section className="row row--streaming" data-tiles={TILE_STYLE} aria-label="Streaming services">
      <ScrollRow label="Streaming services" className="row__scroller row__scroller--posters hide-scroll" contentKey={services.join(",")} centerOn=".card__surface" role="list">
        {services.map((id) => {
          const service = streamingServiceById(id);
          if (!service) return null;
          const logo = LOGOS[id];
          return (
            <div role="listitem" key={id} style={{ display: "contents" }}>
              <div className="card" data-cw="true" onPointerEnter={TILE_STYLE === "glass" ? tiltToward : undefined} onPointerMove={TILE_STYLE === "glass" ? tiltToward : undefined} onPointerLeave={TILE_STYLE === "glass" ? resetTilt : undefined}>
                <Surface to={routes.streaming(id)} className="card__surface" ariaLabel={`${service.name} titles`} background={BRAND[id]?.bg ?? "#000"} backgroundImage={BRAND[id]?.image} style={glowStyle(id)}>
                  <span className="svc__logo">{logo ? <img src={logo} alt="" data-logo={BRAND[id]?.logo} loading="lazy" decoding="async" draggable={false} /> : <span className="svc__name">{service.name}</span>}</span>
                </Surface>
                <div className="card__title">{service.name}</div>
              </div>
            </div>
          );
        })}
      </ScrollRow>
    </section>
  );
}
