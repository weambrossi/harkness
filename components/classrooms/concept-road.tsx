"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Loader2, Play } from "lucide-react";
import { Avatar } from "@/components/avatars/avatar";
import { Coin, PixelIcon } from "@/components/library/pixel-art";
import { buttonVariants } from "@/components/ui/button";
import { MASTERY_LABEL } from "@/lib/classrooms/mastery";
import { ROAD_GAP, roadStops } from "@/lib/classrooms/road";
import { daysAgo } from "@/lib/daysAgo";
import type { Rating } from "@/lib/scoring/strength";
import type { AvatarSpec } from "@/lib/students/types";
import { cn } from "@/lib/utils";

export type RoadConcept = {
  id: string;
  title: string;
  summary: string;
  rating: Rating | "untaught";
  /** The concept's own score across sessions, 0 to 100. */
  score: number | null;
  /** Scored sessions behind that score. */
  sessions: number;
  lastTaughtAt: Date | null;
  /** The newest scored session that taught it. `overall` covers the whole session, not just this concept. */
  latestSession: { id: string; overall: number | null } | null;
  /** A session that taught it is still being scored. */
  scoring: boolean;
};

/** Each tier has its own shape, so colour is never the only signal. */
const TIER: Record<Rating, { stop: string; chip: string }> = {
  weak: { stop: "road-stop-weak", chip: "bg-mastery-weak text-mastery-weak-ink" },
  okay: { stop: "road-stop-okay", chip: "bg-mastery-okay text-mastery-okay-ink" },
  strong: { stop: "road-stop-strong", chip: "bg-mastery-strong text-mastery-strong-ink" },
};
const CHIP = "inline-flex h-6 items-center gap-1.5 px-2.5 text-small font-medium";

function MasteryChip({ rating }: { rating: Rating | "untaught" }) {
  if (rating === "untaught") return <span className={cn(CHIP, "border border-line text-ink-muted")}>{MASTERY_LABEL.untaught}</span>;
  const { chip } = TIER[rating];
  return (
    <span className={cn(CHIP, chip)}>
      <PixelIcon name={rating} scale={1.5} /> {MASTERY_LABEL[rating]}
    </span>
  );
}

/** What a stop says to a screen reader: everything its colour, icon and labels show. */
function stopLabel(c: RoadConcept, next: boolean) {
  return [
    c.title,
    c.rating === "untaught" && c.scoring ? null : MASTERY_LABEL[c.rating],
    c.score != null && `${c.score} out of 100`,
    c.scoring && "scoring",
    next && "next concept",
  ]
    .filter(Boolean)
    .join(", ");
}

/** Mastery and concept score. Hovering shows only this; opening a stop adds the rest. */
function ConceptCard({ concept: c, classroomId, details }: { concept: RoadConcept; classroomId: string; details: boolean }) {
  const meta = [
    c.sessions > 0 && `${c.sessions} scored session${c.sessions === 1 ? "" : "s"}`,
    c.lastTaughtAt && `Last taught ${daysAgo(c.lastTaughtAt)}`,
  ].filter(Boolean);
  return (
    <div className={cn("anim-fade flex flex-col pixel-pop bg-panel ", details ? "gap-3 p-4" : "gap-2 px-4 py-3")}>
      <p className="text-h3">{c.title}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {(c.rating !== "untaught" || !c.scoring) && <MasteryChip rating={c.rating} />}
        {c.score != null && (
          <span className="text-small text-ink-muted">
            Concept score <span className="font-semibold tabular-nums text-ink">{c.score}/100</span>
          </span>
        )}
        {c.scoring && (
          <span className="inline-flex items-center gap-1.5 text-small text-ink-muted">
            <Loader2 size={14} className="animate-spin" aria-hidden /> {c.rating === "untaught" ? "Scoring…" : "Scoring a new session…"}
          </span>
        )}
      </div>
      {details && (
        <>
          {c.summary && <p className="text-small text-ink-muted">{c.summary}</p>}
          {meta.length > 0 && <p className="text-small text-ink-muted">{meta.join(" · ")}</p>}
          <Link
            href={`/classrooms/${classroomId}/sessions/new?concept=${c.id}`}
            className={buttonVariants({ variant: "primary", size: "lg", className: "w-full" })}
          >
            <Play size={16} fill="currentColor" aria-hidden /> {c.rating === "untaught" && !c.scoring ? "Teach this" : "Teach it again"}
          </Link>
          {c.latestSession && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-line pt-1">
              <Link
                href={`/classrooms/${classroomId}/sessions/${c.latestSession.id}/report`}
                className="flex min-h-11 items-center text-small font-medium underline underline-offset-4"
              >
                View session report
              </Link>
              {c.latestSession.overall != null && (
                <span className="text-small text-ink-muted">
                  Whole session <span className="tabular-nums">{c.latestSession.overall}/100</span>
                </span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Art pixels to CSS: stops are placed on the same grid the library is drawn on. */
const px = (n: number) => `calc(var(--px) * ${n})`;
/** From a stop's centre to the edge of its coin, and the coin's height. */
const COIN_EDGE = 22;

/**
 * The class's concepts as stops on a carpet winding through the library, coloured by mastery.
 * The carpet itself is drawn by LibraryCanvas under the element marked data-road.
 * Hovering a stop gives a quick read; clicking, tapping or Enter opens its details.
 */
export function ConceptRoad({
  classroomId,
  concepts,
  nextIndex,
  walker,
}: {
  classroomId: string;
  concepts: RoadConcept[];
  nextIndex: number;
  /** A student waiting beside the next stop. */
  walker: AvatarSpec | null;
}) {
  const [preview, setPreview] = useState<{ id: string; pinned: boolean } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const cardPrefix = useId();

  useEffect(() => {
    if (!preview) return;
    const getCard = () => document.getElementById(`${cardPrefix}-${preview.id}`);
    const onPointer = (e: PointerEvent) => {
      if (e.target instanceof Node && !getCard()?.parentElement?.contains(e.target)) setPreview(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (getCard()?.contains(document.activeElement)) {
        root.current?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
      }
      setPreview(null);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [cardPrefix, preview]);

  // One extra stop for the flag.
  const stops = roadStops(concepts.length + 1);
  const end = stops[concepts.length];

  return (
    <div ref={root} data-road className="relative w-full" style={{ height: px(end.y + ROAD_GAP / 2) }}>
      <ol>
        {concepts.map((c, i) => {
          const { x, y } = stops[i];
          // Labels sit outside the bend, clear of the carpet; on phones there's only room inside it.
          const left = x < 0;
          const open = preview?.id === c.id;
          const cardId = `${cardPrefix}-${c.id}`;
          const next = i === nextIndex;
          const tier = c.rating === "untaught" ? null : TIER[c.rating];
          const pinned = open && preview.pinned;
          return (
            <li
              key={c.id}
              className={open ? "relative z-20" : undefined}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") {
                  setPreview((current) => current?.pinned ? current : { id: c.id, pinned: false });
                }
              }}
              onPointerLeave={() => {
                setPreview((current) => current?.id === c.id && !current.pinned ? null : current);
              }}
              onBlur={(event) => {
                // Tabbing on to another control closes the details, so they never cover it.
                const to = event.relatedTarget;
                if (to && !event.currentTarget.contains(to)) setPreview((current) => current?.id === c.id ? null : current);
              }}
            >
              <button
                type="button"
                aria-label={stopLabel(c, next)}
                aria-expanded={pinned}
                aria-controls={pinned ? cardId : undefined}
                onClick={() => {
                  setPreview((current) => current?.id === c.id && current.pinned ? null : { id: c.id, pinned: true });
                }}
                className={cn(
                  "group absolute flex items-center gap-3",
                  left ? "road-left min-[60rem]:flex-row-reverse" : "road-right flex-row-reverse min-[60rem]:flex-row",
                )}
                style={{ top: px(y - COIN_EDGE), height: px(COIN_EDGE * 2), "--stop-x": px(x) } as React.CSSProperties}
              >
                <span className={cn("road-stop relative", tier ? tier.stop : "road-stop-todo", next && "road-stop-next")}>
                  {next && walker && (
                    <span className={cn("absolute bottom-0 max-[60rem]:hidden", left ? "left-full" : "right-full")} aria-hidden>
                      <Avatar avatar={walker} name="" size={72} state="happy" showBadge={false} />
                    </span>
                  )}
                  <Coin
                    tier={c.rating}
                    next={next}
                    icon={c.rating !== "untaught" ? c.rating : next ? "play" : undefined}
                    number={c.rating === "untaught" && !next ? i + 1 : undefined}
                  />
                </span>
                <span className="pixel-frame min-w-0 bg-paper px-3 py-1.5 text-left text-ink">
                  <span className="line-clamp-3 text-balance font-display text-[20px] leading-[21px] decoration-2 underline-offset-4 group-hover:underline sm:text-[22px] sm:leading-[23px]">
                    {c.title}
                  </span>
                  {(next || c.scoring) && (
                    <span className="mt-1 flex items-center gap-2 text-small text-ink-muted">
                      {next && <span className="bg-pop-yellow px-2 font-display text-[18px] leading-[21px] text-sticky-ink">Next</span>}
                      {c.scoring && "Scoring…"}
                    </span>
                  )}
                </span>
              </button>

              {open && (
                <div
                  id={cardId}
                  // The padding bridges the space below the stop so the pointer can enter the card.
                  className="absolute w-[min(320px,100%)] pt-3"
                  style={{ top: px(y + 16), left: `clamp(0px, calc(50% + ${px(x)} - 160px), calc(100% - min(320px,100%)))` }}
                >
                  <ConceptCard concept={c} classroomId={classroomId} details={preview.pinned} />
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <span aria-hidden className="road-stop absolute" style={{ left: `calc(50% + ${px(end.x - COIN_EDGE)})`, top: px(end.y - 16) }}>
        <Coin tier="untaught" icon="flag" />
      </span>
    </div>
  );
}
