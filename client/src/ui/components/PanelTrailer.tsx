import { useEffect, useMemo, useRef, useState } from "react";
import type { Content } from "../../domain/types";
import { useAuth } from "../../state/auth";
import { useTrailer } from "../../state/trailer";
import { autoplayWelcome, useTrailerAutoplay } from "../../state/trailerAutoplay";

const PLAYER = "https://www.youtube-nocookie.com";
/** A trailer that is not playing by then is given up. */
const GIVE_UP_MS = 7000;
/** Many that YouTube won't play send no error: they start to load and fall back to "not started". One that stays there this long is given up at once. */
const FELL_BACK_MS = 1200;
const MAX_TRIES = 3;
/** YouTube lays its own pause icon and title over the first four seconds of any video, and has no way to turn them off: they play out unseen, behind the picture. */
const CLEAR_MS = 4000;

/** How long a title stays open (a panel on Home, or a film's page) before its trailer is fetched, unseen at first: it is on screen about five seconds later. */
const TRAILER_MS = 200;

const NOT_STARTED = -1;
const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
const LOADING = 3;

/** The trailers to play over a title while it is `open` (none until it has stayed open for a moment, and none if the person turned them off), and the sound switch they share. */
export function usePanelTrailer(content: Content, open: boolean, details: Content | null) {
  const autoplay = useTrailerAutoplay((s) => s.enabled);
  const sound = useTrailerAutoplay((s) => s.sound);
  const setSound = useTrailerAutoplay((s) => s.setSound);
  const signedIn = useAuth((s) => s.status === "signedIn");
  const [lingered, setLingered] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!open || !autoplay || !autoplayWelcome()) return undefined;
    const wait = window.setTimeout(() => setLingered(true), TRAILER_MS);
    const onHide = () => document.hidden && setLingered(false); // another tab or app came to the front
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearTimeout(wait);
      document.removeEventListener("visibilitychange", onHide);
      setLingered(false);
    };
  }, [open, autoplay]);
  const known = content.trailerIds?.length ? content.trailerIds : details?.trailerIds;
  // the account's own lookup (the Trailer button's) is only asked for a title whose addon lists none
  const lookup = useTrailer(content, lingered && signedIn && !known?.length);
  const looked = lookup.kind === "found" ? lookup.value : null;
  const live = open && lingered;
  const trailers = useMemo(() => (!live ? [] : known?.length ? known : looked ? [looked] : []), [live, known, looked]);
  return { trailers, playing, setPlaying, sound, setSound };
}

/**
 * A trailer in YouTube's own (cookie-free) player, silent, filling the box it is put in. It is only a picture: no controls, nothing to focus or click.
 * `onPlaying(true)` comes once it plays with nothing of YouTube's on top and `onPlaying(false)` when it ends, so that YouTube's pause icon, loading,
 * "Video unavailable" and "more videos" screens are never seen. A trailer that won't play is followed by the title's next one. The player is driven by messages, which needs none of YouTube's script in our page.
 */
export function PanelTrailer({ ids, onPlaying }: { ids: readonly string[]; onPlaying: (playing: boolean) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [over, setOver] = useState(false);
  const id = over || attempt >= MAX_TRIES ? undefined : ids[attempt];
  const sound = useTrailerAutoplay((s) => s.sound);
  const setSound = useTrailerAutoplay((s) => s.setSound);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const started = useRef(false);
  /** The trailer is on screen (it starts unseen, see CLEAR_MS). */
  const shown = useRef(false);
  const onPlayingRef = useRef(onPlaying);
  onPlayingRef.current = onPlaying;

  const send = (message: object) => frame.current?.contentWindow?.postMessage(JSON.stringify(message), PLAYER);
  const command = (func: string, ...args: unknown[]) => send({ event: "command", func, args });

  useEffect(() => {
    if (!id) return undefined;
    started.current = false;
    shown.current = false;
    let heard = false;
    let playing = false;
    let loading = false;
    let fellBack = 0;
    let clear = 0;
    // the player answers only once it has been told that someone is listening, and it may not be ready for that at first
    const hello = window.setInterval(() => (heard ? window.clearInterval(hello) : send({ event: "listening", id: 1 })), 200);
    const next = () => setAttempt((n) => n + 1);
    const giveUp = window.setTimeout(next, GIVE_UP_MS);
    const show = () => {
      shown.current = true;
      if (soundRef.current) command("unMute");
      onPlayingRef.current(true);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== PLAYER || event.source !== frame.current?.contentWindow || typeof event.data !== "string") return;
      let data: { event?: string; info?: { playerState?: number; currentTime?: number } | number | null };
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      heard = true;
      if (data.event === "onError" && !started.current) return next();
      if (!data.info || typeof data.info !== "object") return;
      const { playerState, currentTime } = data.info;
      if (playerState !== undefined) {
        playing = playerState === PLAYING;
        window.clearTimeout(fellBack);
        if (playerState === LOADING) loading = true;
        else if (playerState === NOT_STARTED && loading && !started.current) fellBack = window.setTimeout(next, FELL_BACK_MS);
      }
      if (!playing && !shown.current) {
        window.clearTimeout(clear); // it stalled while unseen: YouTube's icon starts over when it goes on
        clear = 0;
      } else if (started.current && !shown.current && !clear) clear = window.setTimeout(show, CLEAR_MS);
      if (playing && !started.current && (currentTime ?? 0) > 0) {
        started.current = true;
        window.clearTimeout(giveUp);
        clear = window.setTimeout(show, CLEAR_MS);
        command("unloadModule", "captions"); // YouTube turns them on by itself for a muted video, on top of the title's logo
      } else if (started.current && playerState === ENDED) {
        setOver(true);
      } else if (started.current && playerState === PAUSED && soundRef.current) {
        // the browser stopped it for having sound: go on without
        setSound(false);
        command("playVideo");
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.clearInterval(hello);
      window.clearTimeout(giveUp);
      window.clearTimeout(fellBack);
      window.clearTimeout(clear);
      window.removeEventListener("message", onMessage);
      onPlayingRef.current(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (shown.current) command(sound ? "unMute" : "mute");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound]);

  if (!id) return null;
  const query = new URLSearchParams({ autoplay: "1", mute: "1", controls: "0", playsinline: "1", rel: "0", disablekb: "1", fs: "0", iv_load_policy: "3", enablejsapi: "1", origin: window.location.origin });
  return (
    <div className="panel__trailer" {...({ inert: "" } as Record<string, unknown>)}>
      {/* YouTube refuses to play for a page that does not say which site it is, and our pages say nothing by default */}
      <iframe key={id} ref={frame} src={`${PLAYER}/embed/${id}?${query}`} title="Trailer" allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" />
    </div>
  );
}
