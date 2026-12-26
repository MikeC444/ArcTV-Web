import { useEffect, useRef, type ReactNode } from "react";
import { MdArrowBack, MdCheck, MdChevronRight, MdFastForward, MdGraphicEq, MdHighQuality, MdInfo, MdPlayCircle, MdSpeed, MdSubtitles, MdSwapHoriz } from "react-icons/md";
import type { Stream } from "../../domain/types";
import { formatSpeed } from "../../lib/format";
import { IconButton, Switch } from "../components/Buttons";
import { Surface } from "../components/Surface";
import type { EngineTracks, TrackOption } from "./engine";
import { AudioInfoText, PLAYBACK_SPEEDS, sourceInfoRows, useOverlayLifecycle } from "./overlays";

export type PlayerMenuView = "settings" | "subtitles" | "audio" | "audio-info" | "quality" | "speed" | "advanced" | "info";

const TITLES: Record<PlayerMenuView, string> = { settings: "Settings", advanced: "Settings", subtitles: "Subtitles", audio: "Audio", "audio-info": "Audio", quality: "Quality", speed: "Playback speed", info: "Source Info" };

interface PlayerMenuProps {
  view: PlayerMenuView;
  /** Opened from the settings list, so there is something to go back to. */
  nested: boolean;
  tracks: EngineTracks;
  stream: Stream;
  engine: string;
  speed: number;
  audioHint: "single" | "unsupported";
  /** Null for a film: there is no next episode to play. */
  autoplayNext: boolean | null;
  skipIntro: boolean;
  onAutoplayNext(on: boolean): void;
  onSkipIntro(on: boolean): void;
  onSubtitles(id: string | null): void;
  onAudio(id: string | null): void;
  onQuality(id: string | null): void;
  onSpeed(speed: number): void;
  onChangeSource(): void;
  onOpen(view: PlayerMenuView): void;
  /** One step back: to the settings list, or closed. */
  onClose(): void;
}

/** The modern player's one menu: a small glass panel above the bar. The picture stays bright and the bar stays usable while it is open. */
export function PlayerMenu(props: PlayerMenuProps) {
  // a new panel for each view, so each one starts at its own top with the focus on its chosen line
  const last = useRef<PlayerMenuView | null>(null);
  const cameFrom = last.current;
  useEffect(() => {
    last.current = props.view;
  }, [props.view]);
  return <Panel key={props.view} {...props} cameFrom={cameFrom} />;
}

function Panel({ cameFrom, ...props }: PlayerMenuProps & { cameFrom: PlayerMenuView | null }) {
  const { view, nested, onClose } = props;
  const start = useRef(`[data-view="${cameFrom}"],[aria-selected="true"],.pglass__row`); // back in the list, on the line it was opened from
  const root = useOverlayLifecycle(onClose, start.current);
  return (
    <div ref={root} className="pglass" role="dialog" aria-label={TITLES[view]} data-spatial-trap="true" data-nested={nested || undefined}>
      {view === "settings" || view === "advanced" ? null : (
        <div className="pglass__head">
          {nested ? <IconButton icon={<MdArrowBack />} label="Back to settings" compact showBackground={false} borderColor="#fff" clickSound="back" onClick={onClose} /> : null}
          <h2>{TITLES[view]}</h2>
        </div>
      )}
      <Body {...props} />
    </div>
  );
}

function Body(p: PlayerMenuProps) {
  switch (p.view) {
    case "quality":
      return <Options title="Quality" options={p.tracks.quality} onSelect={p.onQuality} />;
    case "audio":
      return <Options title="Audio" options={p.tracks.audio} onSelect={p.onAudio} />;
    case "subtitles":
      return <Options title="Subtitles" options={[{ id: "", label: "Off", selected: !p.tracks.subtitles.some((t) => t.selected) }, ...p.tracks.subtitles]} onSelect={(id) => p.onSubtitles(id || null)} />;
    case "speed":
      return <Options title="Playback speed" options={PLAYBACK_SPEEDS.map((s) => ({ id: String(s), label: formatSpeed(s), selected: s === p.speed }))} onSelect={(id) => p.onSpeed(Number(id))} />;
    case "audio-info":
      return <div className="pglass__text"><AudioInfoText hint={p.audioHint} /></div>;
    case "info":
      return (
        <dl className="pglass__info">
          {sourceInfoRows(p.stream, p.tracks, p.engine).map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      );
    default:
      return <SettingsList {...p} />;
  }
}

function SettingsList({ tracks, speed, audioHint, autoplayNext, skipIntro, onAutoplayNext, onSkipIntro, onChangeSource, onOpen }: PlayerMenuProps) {
  const chosen = (list: TrackOption[], otherwise: string) => list.find((t) => t.selected)?.label ?? otherwise;
  return (
    <div>
      {tracks.quality.length > 1 ? <Row icon={<MdHighQuality />} name="Quality" value={chosen(tracks.quality, "Auto")} view="quality" onClick={() => onOpen("quality")} /> : null}
      {tracks.subtitles.length > 0 ? <Row icon={<MdSubtitles />} name="Subtitles" value={chosen(tracks.subtitles, "Off")} view="subtitles" onClick={() => onOpen("subtitles")} /> : null}
      {tracks.audio.length > 1 ? (
        <Row icon={<MdGraphicEq />} name="Audio" value={chosen(tracks.audio, "Auto")} view="audio" onClick={() => onOpen("audio")} />
      ) : (
        <Row icon={<MdGraphicEq />} name="Audio" value={audioHint === "single" ? tracks.audio[0]?.label ?? "One track" : "One choice"} view="audio-info" onClick={() => onOpen("audio-info")} />
      )}
      <Row icon={<MdSpeed />} name="Playback speed" value={speed === 1 ? "Normal" : formatSpeed(speed)} view="speed" onClick={() => onOpen("speed")} />
      {autoplayNext === null ? null : <Row icon={<MdPlayCircle />} name="Autoplay next episode" on={autoplayNext} onClick={() => onAutoplayNext(!autoplayNext)} />}
      <Row icon={<MdFastForward />} name="Skip intro" on={skipIntro} onClick={() => onSkipIntro(!skipIntro)} />
      <Row icon={<MdInfo />} name="Source info" view="info" onClick={() => onOpen("info")} />
      <Row icon={<MdSwapHoriz />} name="Change source" onClick={onChangeSource} />
    </div>
  );
}

/** A line of the settings list: opens something, or (with [on]) is a switch. */
function Row({ icon, name, value, on, view, onClick }: { icon: ReactNode; name: string; value?: string; on?: boolean; view?: PlayerMenuView; onClick(): void }) {
  const isSwitch = on !== undefined;
  return (
    <Surface className="pglass__row" borderColor="#fff" role={isSwitch ? "switch" : undefined} ariaChecked={on} dataAttrs={{ view }} onClick={onClick}>
      {icon}
      <span className="pglass__name">{name}</span>
      {value ? <span className="pglass__value ellipsis">{value}</span> : null}
      {isSwitch ? <Switch checked={on} white /> : <MdChevronRight aria-hidden="true" />}
    </Surface>
  );
}

function Options({ title, options, onSelect }: { title: string; options: TrackOption[]; onSelect(id: string): void }) {
  return (
    <div role="listbox" aria-label={title}>
      {options.map((o) => (
        <Surface key={o.id} className="pglass__row" borderColor="#fff" role="option" ariaPressed={o.selected} onClick={() => onSelect(o.id)}>
          <span className="pglass__name">{o.label}</span>
          {o.selected ? <MdCheck aria-hidden="true" /> : null}
        </Surface>
      ))}
    </div>
  );
}
