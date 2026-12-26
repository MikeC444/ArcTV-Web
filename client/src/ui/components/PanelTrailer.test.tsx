import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTrailerAutoplay } from "../../state/trailerAutoplay";
import { PanelTrailer } from "./PanelTrailer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const PLAYER = "https://www.youtube-nocookie.com";

let host: HTMLDivElement;
let root: Root;
let onPlaying: ReturnType<typeof vi.fn>;
let sent: string[];
const ids = ["aaaaaaaaaaa", "bbbbbbbbbbb"];
const frame = () => host.querySelector("iframe");
const showing = () => frame()?.src.match(/embed\/([\w-]+)/)?.[1];
/** What the player in the frame reports. */
const report = (data: object, origin = PLAYER) => act(() => void window.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(data), origin, source: frame()!.contentWindow })));
const listen = () => { vi.spyOn(frame()!.contentWindow!, "postMessage").mockImplementation(((m: string) => void sent.push(m)) as never); };

beforeEach(() => {
  vi.useFakeTimers();
  useTrailerAutoplay.setState({ sound: false });
  onPlaying = vi.fn();
  sent = [];
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root.render(<PanelTrailer ids={ids} onPlaying={onPlaying as (p: boolean) => void} />));
  listen();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("PanelTrailer", () => {
  it("starts silent, tells YouTube which site it is on, and cannot be focused or clicked", () => {
    expect(showing()).toBe("aaaaaaaaaaa");
    expect(frame()!.src).toContain("autoplay=1&mute=1");
    expect(frame()!.getAttribute("referrerpolicy")).toBe("strict-origin-when-cross-origin");
    expect(frame()!.closest("[inert]")).not.toBeNull();
  });

  it("counts as playing only once the picture moves, and no longer when it ends", () => {
    report({ event: "infoDelivery", info: { playerState: 3, currentTime: 0 } });
    report({ event: "infoDelivery", info: { playerState: 1 } });
    expect(onPlaying).not.toHaveBeenCalled();
    report({ event: "infoDelivery", info: { currentTime: 0.2 } });
    act(() => void vi.advanceTimersByTime(3900));
    expect(onPlaying).not.toHaveBeenCalled(); // YouTube's pause icon is still on it
    act(() => void vi.advanceTimersByTime(100));
    expect(onPlaying).toHaveBeenLastCalledWith(true);
    report({ event: "infoDelivery", info: { playerState: 0 } });
    expect(onPlaying).toHaveBeenLastCalledWith(false);
    expect(frame()).toBeNull();
  });

  it("waits out YouTube's icon again when the trailer stalls before it was shown", () => {
    report({ event: "infoDelivery", info: { playerState: 1, currentTime: 0.2 } });
    act(() => void vi.advanceTimersByTime(3000));
    report({ event: "infoDelivery", info: { playerState: 3 } });
    act(() => void vi.advanceTimersByTime(3000));
    report({ event: "infoDelivery", info: { playerState: 1 } });
    act(() => void vi.advanceTimersByTime(3900));
    expect(onPlaying).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(100));
    expect(onPlaying).toHaveBeenLastCalledWith(true);
  });

  it("goes on to the next trailer when one is refused or stays silent, then stops", () => {
    report({ event: "onError", info: 150 });
    expect(showing()).toBe("bbbbbbbbbbb");
    act(() => void vi.advanceTimersByTime(7000));
    expect(frame()).toBeNull();
    expect(onPlaying).not.toHaveBeenCalledWith(true);
  });

  it("does not wait long for one that starts to load and falls back without an error", () => {
    report({ event: "infoDelivery", info: { playerState: -1 } });
    act(() => void vi.advanceTimersByTime(1500));
    expect(showing()).toBe("aaaaaaaaaaa"); // simply not started yet
    report({ event: "infoDelivery", info: { playerState: 3 } });
    report({ event: "infoDelivery", info: { playerState: -1 } });
    act(() => void vi.advanceTimersByTime(1200));
    expect(showing()).toBe("bbbbbbbbbbb");
  });

  it("ignores messages from any other site", () => {
    report({ event: "infoDelivery", info: { playerState: 1, currentTime: 1 } }, "https://example.com");
    expect(onPlaying).not.toHaveBeenCalled();
  });

  describe("while paused", () => {
    const pause = (paused: boolean) => act(() => root.render(<PanelTrailer ids={ids} paused={paused} onPlaying={onPlaying as (p: boolean) => void} />));
    const commands = () => sent.map((m) => JSON.parse(m) as { func?: string; args?: unknown[] }).filter((m) => m.func);
    beforeEach(() => {
      report({ event: "infoDelivery", info: { playerState: 1, currentTime: 0.2 } });
      act(() => void vi.advanceTimersByTime(4000));
      report({ event: "infoDelivery", info: { currentTime: 21.5 } });
      sent = [];
    });

    it("waits with the same player, then comes back on screen where it was", () => {
      const player = frame();
      pause(true);
      expect(onPlaying).toHaveBeenLastCalledWith(false); // the picture is back
      act(() => void vi.advanceTimersByTime(600));
      expect(commands().at(-1)?.func).toBe("pauseVideo");
      report({ event: "infoDelivery", info: { playerState: 2 } });
      act(() => void vi.advanceTimersByTime(60_000));
      pause(false);
      expect(commands().slice(-2)).toMatchObject([{ func: "seekTo", args: [17.5, true] }, { func: "playVideo" }]);
      report({ event: "infoDelivery", info: { playerState: 1, currentTime: 17.5 } });
      act(() => void vi.advanceTimersByTime(3900));
      expect(onPlaying).toHaveBeenLastCalledWith(false); // YouTube's icon is on it again
      act(() => void vi.advanceTimersByTime(100));
      expect(onPlaying).toHaveBeenLastCalledWith(true);
      expect(frame()).toBe(player);
    });

    it("remembers the place when it is paused again before it was back on screen", () => {
      pause(true);
      act(() => void vi.advanceTimersByTime(600));
      pause(false);
      report({ event: "infoDelivery", info: { playerState: 1, currentTime: 18 } });
      pause(true);
      act(() => void vi.advanceTimersByTime(100));
      pause(false);
      expect(commands().slice(-2)).toMatchObject([{ func: "seekTo", args: [17.5, true] }, { func: "playVideo" }]);
      expect(onPlaying).toHaveBeenLastCalledWith(false);
    });

    it("simply goes on when it is wanted again at once, and keeps the sound that was chosen", () => {
      act(() => useTrailerAutoplay.getState().setSound(true));
      pause(true);
      expect(commands().at(-1)?.func).toBe("mute");
      act(() => void vi.advanceTimersByTime(300));
      pause(false);
      act(() => void vi.advanceTimersByTime(1000));
      expect(onPlaying).toHaveBeenLastCalledWith(true);
      expect(commands().map((m) => m.func)).not.toContain("pauseVideo");
      expect(commands().at(-1)?.func).toBe("unMute");
      expect(useTrailerAutoplay.getState().sound).toBe(true);
    });
  });

  it("turns the sound on when asked, and goes on without it when the browser stops the video for that", () => {
    report({ event: "infoDelivery", info: { playerState: 1, currentTime: 1 } });
    act(() => void vi.advanceTimersByTime(4000));
    act(() => useTrailerAutoplay.getState().setSound(true));
    expect(sent.some((m) => m.includes("unMute"))).toBe(true);
    report({ event: "infoDelivery", info: { playerState: 2 } });
    expect(useTrailerAutoplay.getState().sound).toBe(false);
    expect(sent.at(-1)).toContain('"mute"');
    expect(sent.some((m) => m.includes("playVideo"))).toBe(true);
  });
});
