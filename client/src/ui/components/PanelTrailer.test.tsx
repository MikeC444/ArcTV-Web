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
