import { useWideLayout } from "../../lib/useWideLayout";
import { BackButton } from "./BackButton";

/** LoadingSkeleton.kt */
export const Shimmer = ({ width, height, radius, style }: { width?: string; height?: string; radius?: string; style?: React.CSSProperties }) => (
  <div className="shimmer" style={{ width, height, borderRadius: radius, ...style }} aria-hidden="true" />
);

const dp = (n: number) => `calc(${n} * var(--dp))`;

const POSTER_SLOT = "calc((100% - (var(--poster-cols) - 1) * var(--poster-gap)) / var(--poster-cols))";

function SkeletonRow({ cards = 10 }: { cards?: number }) {
  return (
    <div style={{ marginBottom: dp(32) }}>
      <div style={{ padding: `0 var(--pad-x)` }}>
        <Shimmer width={dp(180)} height={dp(20)} />
      </div>
      <div style={{ display: "flex", gap: "var(--poster-gap)", padding: `${dp(14)} var(--pad-x) 0`, overflow: "hidden" }}>
        {Array.from({ length: cards }, (_, i) => (
          <Shimmer key={i} width={POSTER_SLOT} style={{ flex: "none", aspectRatio: "2 / 3" }} />
        ))}
      </div>
    </div>
  );
}

export function HomeSkeleton() {
  const modern = useWideLayout();
  return (
    <div className={modern ? "home home--modern" : "home"} aria-busy="true" aria-label="Loading">
      <div className={modern ? "hero hero--card" : "hero"}>
        <Shimmer height="100%" radius="0" style={{ position: "absolute", inset: 0 }} />
      </div>
      <div style={{ height: dp(32) }} />
      {[0, 1, 2].map((i) => (
        <SkeletonRow key={i} />
      ))}
    </div>
  );
}

/** The hero's place on Home while it has no title yet (the addons are still answering): a grey block the hero's height, so the rows below do not jump down when it arrives. */
export function HeroSkeleton() {
  const modern = useWideLayout();
  return (
    <div className={modern ? "hero hero--card" : "hero"} aria-busy="true" aria-label="Loading">
      <Shimmer height="100%" radius="0" style={{ position: "absolute", inset: 0 }} />
    </div>
  );
}

/** "You May Also Like" on a title's page of the original layout and of phones (`compact`): its heading and grey pictures, while the titles are looked up. */
export function SimilarSkeleton({ compact }: { compact: boolean }) {
  const title = "You May Also Like";
  if (compact)
    return (
      <section className="similar" aria-label={title} aria-busy="true">
        <h2 className="t-title-lg" style={{ margin: 0, padding: `${dp(6)} var(--pad-x)` }}>{title}</h2>
        <div className="row__scroller" style={{ overflow: "hidden" }} aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="similar__card shimmer" />
          ))}
        </div>
      </section>
    );
  return (
    <section className="detail__similar" aria-label={title} aria-busy="true">
      <h2 className="row__title" style={{ margin: 0 }}>{title}</h2>
      <div className="row__scroller row__scroller--posters" style={{ overflow: "hidden" }} aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <Shimmer key={i} width={POSTER_SLOT} style={{ flex: "none", aspectRatio: "2 / 3" }} />
        ))}
      </div>
    </section>
  );
}

export function RowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div style={{ paddingTop: `calc(var(--nav-h) + ${dp(24)})` }} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonRow key={i} />
      ))}
    </div>
  );
}

/** One grey poster with two grey caption lines under it, the size of a card, taking a grid cell like a card does. `innerRef` lets the grid watch it. */
export const PosterPlaceholder = ({ innerRef }: { innerRef?: React.Ref<HTMLDivElement> }) => (
  <div ref={innerRef} aria-hidden="true">
    <Shimmer style={{ aspectRatio: "2 / 3", width: "100%" }} />
    <Shimmer width="70%" height={dp(14)} style={{ marginTop: dp(12) }} />
    <Shimmer width="32%" height={dp(11)} style={{ marginTop: dp(8) }} />
  </div>
);

export function GridSkeleton({ title, back, headExtra }: { title: string; back?: string; headExtra?: React.ReactNode }) {
  return (
    <div style={{ paddingTop: `calc(var(--nav-h) + ${dp(24)})` }} aria-busy="true" aria-label="Loading">
      {back ? <div className="page__back"><BackButton fallback={back} /></div> : null}
      <div className="page__head">
        <h1 className="t-display-md" style={{ padding: `${dp(4)} var(--pad-x)`, margin: 0 }}>
          {title}
        </h1>
        {headExtra}
      </div>
      <div style={{ display: "flex", gap: dp(8), padding: `${dp(8)} var(--pad-x)` }}>
        {[78, 118, 76].map((w) => (
          <Shimmer key={w} width={dp(w)} height={dp(30)} radius="999px" />
        ))}
      </div>
      <div className="grid" style={{ marginTop: dp(8) }}>
        {Array.from({ length: 14 }, (_, i) => (
          <Shimmer key={i} style={{ aspectRatio: "2 / 3", width: "100%" }} />
        ))}
      </div>
    </div>
  );
}

/** Grey wide (16:9) cells for the Netflix page's grid: placed inside the grid itself, they carry on from the last title in the same row. */
export function WideCells({ count = 20 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true">
          <Shimmer style={{ aspectRatio: "16 / 9", width: "100%" }} />
        </div>
      ))}
    </>
  );
}

/** The Netflix page's grid made only of grey cells, for while its titles load. */
export function WideGridSkeleton({ count = 20 }: { count?: number }) {
  return (
    <div className="nfrows" aria-busy="true" aria-label="Loading">
      <div className="grid">
        <WideCells count={count} />
      </div>
    </div>
  );
}
