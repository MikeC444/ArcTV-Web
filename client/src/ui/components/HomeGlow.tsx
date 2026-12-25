import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ambientLight } from "../../lib/ambientLight";

const FADE_MS = 1200;
/** Lights on top of each other at most: the ones below have long been covered by then. */
const MOST_LIGHTS = 8;

interface Light {
  key: number;
  map: HTMLCanvasElement | null;
}

/**
 * The light Home's featured card throws on the page around it (see ambientLight.ts), fading from one title's to the next's in `fadeMs`. Wider than a phone only.
 * When the next one comes before the last has faded in, all of them stay until the newest covers them: taking a half-faded one's ground away would show as a flash.
 */
export function HomeGlow({ url, upcoming, fadeMs = FADE_MS }: { url: string | null; upcoming: readonly (string | null | undefined)[]; fadeMs?: number }) {
  const [lights, setLights] = useState<Light[]>([]);
  const count = useRef(0);
  useEffect(() => {
    let live = true;
    let timer = 0;
    void (url ? ambientLight(url) : Promise.resolve(null)).then((map) => {
      if (!live) return;
      count.current += 1;
      const light = { key: count.current, map };
      setLights((list) => [...list.slice(1 - MOST_LIGHTS), light]);
      timer = window.setTimeout(() => setLights([light]), fadeMs + 200);
    });
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [url, fadeMs]);
  // the other titles' lights are worked out ahead of their turn, one after another
  useEffect(() => {
    let live = true;
    void (async () => {
      for (const next of upcoming) if (live && next) await ambientLight(next);
    })();
    return () => {
      live = false;
    };
  }, [upcoming]);
  return (
    <div className="home__glow" aria-hidden="true" style={{ "--glow-ms": `${fadeMs}ms` } as CSSProperties}>
      {lights.map((light) => (
        <LightCanvas key={light.key} map={light.map} />
      ))}
    </div>
  );
}

function LightCanvas({ map }: { map: HTMLCanvasElement | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    if (map) return ctx.drawImage(map, 0, 0);
    ctx.fillStyle = getComputedStyle(document.body).backgroundColor; // no light: the page's own colour fades in over the last one
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }, [map]);
  return <canvas ref={canvas} className="home__light" width={map?.width ?? 1} height={map?.height ?? 1} data-on={map ? "true" : "false"} />;
}
