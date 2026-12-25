import { useEffect, useRef, useState } from "react";
import { ambientLight } from "../../lib/ambientLight";

/** The old light is taken away once the new one has faded in over it (a little longer than the fade of .home__light). */
const FADE_MS = 1400;

interface Light {
  key: number;
  map: HTMLCanvasElement | null;
}

/** The light Home's featured card throws on the page around it (see ambientLight.ts), fading from one title's to the next's. Wider than a phone only. */
export function HomeGlow({ url, upcoming }: { url: string | null; upcoming: readonly (string | null | undefined)[] }) {
  const [lights, setLights] = useState<Light[]>([]);
  const count = useRef(0);
  useEffect(() => {
    let live = true;
    let timer = 0;
    void (url ? ambientLight(url) : Promise.resolve(null)).then((map) => {
      if (!live) return;
      count.current += 1;
      const light = { key: count.current, map };
      setLights((list) => [...list.slice(-1), light]);
      timer = window.setTimeout(() => setLights([light]), FADE_MS);
    });
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [url]);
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
    <div className="home__glow" aria-hidden="true">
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
