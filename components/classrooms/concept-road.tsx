"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Check, Flag, Loader2, Play, Repeat2, TriangleAlert, type LucideIcon } from "lucide-react";
import { Avatar } from "@/components/avatars/avatar";
import { buttonVariants } from "@/components/ui/button";
import { MASTERY_LABEL } from "@/lib/classrooms/mastery";
import { roadStops } from "@/lib/classrooms/road";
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
const TIER: Record<Rating, { icon: LucideIcon; stop: string; chip: string }> = {
  weak: { icon: TriangleAlert, stop: "road-stop-weak", chip: "bg-mastery-weak text-mastery-weak-ink" },
  okay: { icon: Repeat2, stop: "road-stop-okay", chip: "bg-mastery-okay text-mastery-okay-ink" },
  strong: { icon: Check, stop: "road-stop-strong", chip: "bg-mastery-strong text-mastery-strong-ink" },
};
const CHIP = "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-small font-medium";

function MasteryChip({ rating }: { rating: Rating | "untaught" }) {
  if (rating === "untaught") return <span className={cn(CHIP, "border border-line text-ink-muted")}>{MASTERY_LABEL.untaught}</span>;
  const { icon: Icon, chip } = TIER[rating];
  return (
    <span className={cn(CHIP, chip)}>
      <Icon size={14} strokeWidth={2.5} aria-hidden /> {MASTERY_LABEL[rating]}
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
    <div className={cn("anim-fade flex flex-col rounded-lg border border-line bg-panel shadow-pop", details ? "gap-3 p-4" : "gap-2 px-4 py-3")}>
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

// Match .road-stop in globals.css.
const STOP = 72;
const STOP_FACE = 60;

/**
 * The class's concepts as stops on a narrow winding road, coloured by mastery.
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
    <div ref={root} className="relative mx-auto w-full max-w-[480px]" style={{ height: end.y + STOP / 2 + 8 }}>
      <ol>
        {concepts.map((c, i) => {
          const { x, y } = stops[i];
          // Labels sit on the inside of the bend, which keeps the road narrow.
          const labelRight = x <= 0;
          const open = preview?.id === c.id;
          const cardId = `${cardPrefix}-${c.id}`;
          const next = i === nextIndex;
          const tier = c.rating === "untaught" ? null : TIER[c.rating];
          const TierIcon = tier?.icon;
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
                className={cn("group absolute flex items-center", next ? "gap-5" : "gap-3", labelRight ? "text-left" : "flex-row-reverse text-right")}
                style={{
                  top: y - STOP / 2,
                  height: STOP,
                  ...(labelRight
                    ? { left: `calc(50% + ${x - STOP / 2}px)`, maxWidth: `calc(50% + ${STOP / 2 - x}px)` }
                    : { right: `calc(50% - ${x + STOP / 2}px)`, maxWidth: `calc(50% + ${x + STOP / 2}px)` }),
                }}
              >
                <span
                  className={cn("road-stop relative", tier ? tier.stop : "road-stop-todo", next && "road-stop-next")}
                >
                  {next && walker && (
                    <span className={cn("absolute -bottom-1 max-sm:[zoom:0.8]", labelRight ? "right-full mr-3" : "left-full ml-3")} aria-hidden>
                      <Avatar avatar={walker} name="" size={60} state="happy" showBadge={false} />
                    </span>
                  )}
                  {TierIcon ? (
                    <TierIcon size={28} strokeWidth={3} aria-hidden />
                  ) : next ? (
                    <Play size={26} fill="currentColor" className="relative" aria-hidden />
                  ) : (
                    <span className="font-display text-[24px] font-bold" aria-hidden>
                      {i + 1}
                    </span>
                  )}
                </span>
                <span className="min-w-0">
                  <span className="line-clamp-3 text-balance text-[16px] font-semibold leading-5 decoration-2 underline-offset-4 group-hover:underline">
                    {c.title}
                  </span>
                  {(next || c.scoring) && (
                    <span className={cn("mt-1 flex items-center gap-2 text-small text-ink-muted", !labelRight && "justify-end")}>
                      {next && <span className="rounded-full bg-ink px-2 font-medium text-paper">Next</span>}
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
                  style={{ top: y + STOP / 2, left: `clamp(0px, calc(50% + ${x - 160}px), calc(100% - min(320px,100%)))` }}
                >
                  <ConceptCard concept={c} classroomId={classroomId} details={preview.pinned} />
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <span
        aria-hidden
        className="road-stop road-stop-todo absolute"
        style={{ left: `calc(50% + ${end.x - STOP / 2}px)`, top: end.y - STOP_FACE / 2 }}
      >
        <Flag size={26} strokeWidth={2.5} />
      </span>
    </div>
  );
}
