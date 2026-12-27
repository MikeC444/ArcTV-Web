import { useEffect, useRef, useState, type ReactNode } from "react";

const reduceMotion = (): boolean => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isTest = (): boolean => (import.meta as { env?: { MODE?: string } }).env?.MODE === "test";

/** A number that counts up to its value on first show and between refreshes (just shows it for people who prefer less motion). */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(isTest() || reduceMotion() ? value : 0);
  const from = useRef(shown);
  useEffect(() => {
    if (isTest() || reduceMotion()) {
      setShown(value);
      return undefined;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 700);
      const eased = 1 - (1 - t) ** 3;
      const next = Math.round(origin + (value - origin) * eased);
      setShown(next);
      from.current = next;
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown.toLocaleString()}</>;
}

/** Small columns under a tile's number, the last one (today, this week) bright. */
export function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  return (
    <div className="dd-spark" aria-hidden="true">
      {values.map((v, i) => <i key={i} style={{ height: `${Math.max(4, (v / max) * 100)}%` }} />)}
    </div>
  );
}

/** A card with a small heading; [onOpen] makes the whole card a button to the view with the full picture. */
export function Card({ title, aside, className, onOpen, children }: { title?: ReactNode; aside?: ReactNode; className?: string; onOpen?: () => void; children: ReactNode }) {
  return (
    <section className={`dd-card${className ? ` ${className}` : ""}`} data-open={onOpen ? "true" : undefined}>
      {title || aside ? (
        <header className="dd-card__head">
          <h2 className="dd-lbl">{title}</h2>
          {aside}
        </header>
      ) : null}
      {children}
      {onOpen ? <button type="button" className="dd-card__open" onClick={onOpen} aria-label={`Open ${typeof title === "string" ? title : "details"}`} /> : null}
    </section>
  );
}

/** One headline number. */
export function Stat({ label, value, note, tone, children }: { label: string; value: number | string; note?: ReactNode; tone?: "warn" | "live"; children?: ReactNode }) {
  return (
    <div className="dd-stat" data-tone={tone}>
      <div className="dd-lbl">{label}</div>
      <div className="dd-big">{typeof value === "number" ? <CountUp value={value} /> : value}</div>
      {note ? <div className="dd-sub">{note}</div> : null}
      {children}
    </div>
  );
}

/** The shared horizontal bar used for shares of a whole. */
export function Bar({ percent, color }: { percent: number; color?: string }) {
  return (
    <span className="dd-bar" aria-hidden="true">
      <i style={{ width: `${Math.max(percent > 0 ? 3 : 0, Math.min(100, percent))}%`, ...(color ? { background: color } : {}) }} />
    </span>
  );
}

export function Delta({ value, suffix = "" }: { value: number; suffix?: string }) {
  if (value === 0) return <span className="dd-flat">no change{suffix}</span>;
  return <span className={value > 0 ? "dd-up" : "dd-down"}>{value > 0 ? "▲" : "▼"} {Math.abs(value).toLocaleString()}{suffix}</span>;
}
