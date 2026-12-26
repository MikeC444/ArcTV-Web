import { useEffect, type RefObject } from "react";

/** The part of VTTCue this needs. */
export interface MovableCue {
  startTime: number;
  endTime: number;
  text: string;
  line: number | "auto";
}

/** Only captions shown now or soon are moved: a film has well over a thousand. */
const AHEAD_SECONDS = 30;

/** Moves captions that sit at the bottom up by [lines] lines, remembering where each was. Ones placed elsewhere on purpose (a sign, a song) stay. */
export function liftCues(cues: Iterable<MovableCue>, now: number, lines: number, was: Map<MovableCue, number | "auto">): void {
  for (const cue of cues) {
    if (cue.endTime < now || cue.startTime > now + AHEAD_SECONDS) continue;
    const from = was.has(cue) ? was.get(cue)! : cue.line;
    if (from !== "auto" && !(from < 0 && from > -lines)) continue;
    was.set(cue, from);
    // the number is where its first line goes, counted from the bottom, so a caption of two lines starts one line higher
    const line = -(lines + cue.text.split("\n").length);
    if (cue.line !== line) cue.line = line;
  }
}

export function dropCues(was: Map<MovableCue, number | "auto">): void {
  was.forEach((line, cue) => (cue.line = line));
  was.clear();
}

/** Browsers draw a caption's line at about this part of the video's height. */
const LINE_HEIGHT = 0.0586;

/** While [bar] is showing, captions sit just above it instead of behind it. */
export function useCaptionsAbove(video: RefObject<HTMLVideoElement | null>, bar: RefObject<HTMLElement | null>, showing: boolean): void {
  useEffect(() => {
    const v = video.current;
    if (!v || !showing) return undefined;
    const was = new Map<MovableCue, number | "auto">();
    const lift = () => {
      const top = bar.current?.getBoundingClientRect().top;
      const box = v.getBoundingClientRect();
      if (top === undefined || box.height === 0) return;
      const lines = Math.ceil((box.bottom - top) / (box.height * LINE_HEIGHT));
      for (const track of Array.from(v.textTracks)) {
        if (track.mode === "showing" && track.cues) liftCues(Array.from(track.cues) as unknown as MovableCue[], v.currentTime, lines, was);
      }
    };
    lift();
    const tracks = v.textTracks;
    const watched = new Set<TextTrack>();
    const watch = () => {
      Array.from(tracks).forEach((track) => {
        if (watched.has(track)) return;
        watched.add(track);
        track.addEventListener("cuechange", lift);
      });
      lift();
    };
    watch();
    tracks.addEventListener("change", watch);
    tracks.addEventListener("addtrack", watch);
    window.addEventListener("resize", lift);
    return () => {
      tracks.removeEventListener("change", watch);
      tracks.removeEventListener("addtrack", watch);
      window.removeEventListener("resize", lift);
      watched.forEach((track) => track.removeEventListener("cuechange", lift));
      dropCues(was);
    };
  }, [video, bar, showing]);
}
