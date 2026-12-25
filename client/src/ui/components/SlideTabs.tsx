import { useEffect, useLayoutEffect, useRef } from "react";

interface SlideTabsProps<T extends string> {
  label: string;
  options: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  onChange: (id: T) => void;
  className?: string;
  /** Where DOWN from the top bar lands. */
  primary?: boolean;
}

/** One choice out of a line of buttons. The white pill on the chosen one slides to the next, as in the top bar; it lies between the buttons' own grey and their names. */
export function SlideTabs<T extends string>({ label, options, value, onChange, className = "", primary }: SlideTabsProps<T>) {
  const root = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const last = useRef<{ value: T | null; at: string }>({ value: null, at: "" });
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const place = () => {
      const on = el.querySelector<HTMLElement>('[aria-pressed="true"]');
      const mark = pill.current;
      if (!on || !mark) return;
      const at = `${on.offsetLeft} ${on.offsetTop} ${on.offsetWidth} ${on.offsetHeight}`;
      if (at === last.current.at) return;
      // it slides when another one is chosen, and is simply there at first and when the line itself changes size
      mark.dataset.slide = String(last.current.at !== "" && last.current.value !== value);
      last.current = { value, at };
      mark.style.width = `${on.offsetWidth}px`;
      mark.style.height = `${on.offsetHeight}px`;
      mark.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
    };
    place();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(place);
    el.querySelectorAll("button").forEach((button) => observer.observe(button));
    return () => observer.disconnect();
  }, [value, options]);

  // in a line that scrolls sideways, the chosen one is brought to the middle
  const shown = useRef(false);
  useEffect(() => {
    const strip = root.current?.parentElement;
    const on = root.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (strip && on && strip.scrollWidth > strip.clientWidth + 1) {
      const middle = on.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft + on.offsetWidth / 2 - strip.clientWidth / 2;
      strip.scrollTo({ left: middle, behavior: shown.current ? "smooth" : "auto" });
    }
    shown.current = true;
  }, [value]);

  return (
    <div ref={root} className={`stabs ${className}`} role="group" aria-label={label}>
      <span ref={pill} className="stabs__pill" aria-hidden="true" />
      {options.map((option) => (
        <button key={option.id} type="button" className="stabs__tab" aria-pressed={option.id === value} data-autofocus={(primary && option.id === value) || undefined} onClick={() => onChange(option.id)}>
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}
