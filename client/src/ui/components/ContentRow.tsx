import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { HomeSection } from "../../domain/types";
import { ContentCard } from "./ContentCard";
import { HomePanel } from "./HomePanel";
import { ScrollRow } from "./ScrollRow";

/** A row builds this many posters at first and more as you scroll toward its end (a full catalogue row is ~100; building them all, in ~30 rows, froze phones). */
const ROW_PAGE = 30;

interface ContentRowProps {
  section: HomeSection;
  compact?: boolean;
  headingLevel?: 2 | 3;
  /** Home on anything wider than a phone: tall panels without captions, each of which opens in place on hover or keyboard focus (see HomePanel). */
  panels?: boolean;
  /** Shown beside the title. */
  extra?: ReactNode;
}

/** ui/components/ContentRow.kt — titled horizontal row (poster size comes from --poster-cols); on desktop, hover arrows page it for mouse users. */
export function ContentRow({ section, compact, headingLevel = 2, panels = false, extra }: ContentRowProps) {
  const [visible, setVisible] = useState(ROW_PAGE);
  const total = section.items.length;

  useEffect(() => setVisible(ROW_PAGE), [section.id]);

  // which panel is open, if any; only one per row
  const [openId, setOpenId] = useState<string | null>(null);
  const setOpen = useCallback((id: string, open: boolean) => setOpenId((current) => (open ? id : current === id ? null : current)), []);

  // within two screens of the end: build the next batch of posters
  const nearEnd = (el: HTMLDivElement) => {
    if (el.scrollLeft + el.clientWidth * 3 > el.scrollWidth) setVisible((v) => (v < total ? Math.min(total, v + ROW_PAGE) : v));
  };
  const Heading = `h${headingLevel}` as "h2" | "h3";
  const heading = (
    <Heading className="row__title" style={{ margin: 0 }}>
      {section.title}
    </Heading>
  );

  return (
    <section className="row" data-compact={compact || undefined} data-panels={panels || undefined} data-open={(panels && openId !== null) || undefined} aria-label={section.title}>
      {extra ? (
        <div className="row__head">
          {heading}
          {extra}
        </div>
      ) : (
        heading
      )}
      <ScrollRow label={section.title} className="row__scroller row__scroller--posters hide-scroll" contentKey={`${section.id}:${total}:${visible}`} centerOn=".card__surface" onMeasure={nearEnd} role="list">
        {section.items.slice(0, visible).map((content) => (
          <div role="listitem" key={content.id} style={{ display: "contents" }}>
            {panels ? <HomePanel content={content} style={section.style} open={openId === content.id} rowOpen={openId !== null} onOpenChange={setOpen} /> : <ContentCard content={content} style={section.style} />}
          </div>
        ))}
      </ScrollRow>
    </section>
  );
}
