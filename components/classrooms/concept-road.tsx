"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, Flag, Play } from "lucide-react";
import { Avatar } from "@/components/avatars/avatar";
import { buttonVariants } from "@/components/ui/button";
import { roadPath, roadStop } from "@/lib/classrooms/road";
import type { Rating } from "@/lib/scoring/strength";
import type { AvatarSpec } from "@/lib/students/types";
import { cn } from "@/lib/utils";

export type RoadConcept = { id: string; title: string; summary: string; rating: Rating | "untaught"; score: number | null };

const RATING: Record<Rating, { label: string; intensity: number }> = {
  strong: { label: "Strong", intensity: 100 },
  okay: { label: "Okay", intensity: 55 },
  weak: { label: "Weak", intensity: 25 },
};

const STOP = 72;

/** The class's concepts as stops on a winding road. Any stop can be opened and taught from. */
export function ConceptRoad({
  classroomId,
  concepts,
  nextIndex,
  walker,
}: {
  classroomId: string;
  concepts: RoadConcept[];
  nextIndex: number;
  /** A student standing on the next stop. */
  walker: AvatarSpec | null;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openId) return;
    const onPointer = (e: PointerEvent) => {
      if (!(e.target as Element).closest("[data-road-stop]")) setOpenId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      root.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
      setOpenId(null);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [openId]);

  const travelled = Math.max(nextIndex, concepts.findLastIndex((c) => c.rating !== "untaught"));
  // One extra stop for the flag.
  const stops = concepts.length + 1;
  const end = roadStop(concepts.length);
  const height = end.y + STOP / 2 + 8;
  const line = { fill: "none", strokeLinecap: "round", vectorEffect: "non-scaling-stroke" } as const;

  return (
    <div ref={root} className="relative mx-auto w-full max-w-[560px]" style={{ height }}>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
        <path d={roadPath(stops)} {...line} stroke="var(--line)" strokeWidth={26} />
        {travelled > 0 && <path d={roadPath(travelled + 1)} {...line} stroke="var(--accent)" strokeWidth={26} />}
        <path d={roadPath(stops)} {...line} stroke="var(--panel)" strokeWidth={3} strokeDasharray="1 14" />
      </svg>

      <ol>
        {concepts.map((c, i) => {
          const { x, y } = roadStop(i);
          const labelRight = x < 50;
          const open = openId === c.id;
          const next = i === nextIndex;
          const rating = c.rating === "untaught" ? null : RATING[c.rating];
          const status = rating ? `${rating.label}${c.score != null ? `, ${c.score}` : ""}` : null;
          return (
            <li key={c.id} data-road-stop className={open ? "relative z-20" : undefined}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : c.id)}
                className={cn("group absolute flex items-center gap-4", labelRight ? "text-left" : "flex-row-reverse text-right")}
                style={{
                  top: y - STOP / 2,
                  height: STOP,
                  ...(labelRight
                    ? { left: `calc(${x}% - ${STOP / 2}px)`, right: 0 }
                    : { right: `calc(${100 - x}% - ${STOP / 2}px)`, left: 0 }),
                }}
              >
                <span
                  className={cn("road-stop relative", next && "road-stop-next", !rating && !next && "road-stop-todo")}
                  style={rating && !next ? ({
                          "--stop-fill": `color-mix(in srgb, var(--accent) ${rating.intensity}%, var(--panel))`,
                          // Paler stops sit near the panel colour, so they take its ink.
                          ...(rating.intensity < 100 ? { color: "var(--ink)" } : {}),
                        } as React.CSSProperties) : undefined}
                >
                  {next && walker && (
                    <span className="absolute bottom-[46px] left-1/2 -translate-x-1/2" aria-hidden>
                      <Avatar avatar={walker} name="" size={50} state="happy" showBadge={false} />
                    </span>
                  )}
                  {next ? (
                    <Play size={26} fill="currentColor" className="relative" aria-hidden />
                  ) : rating ? (
                    <Check size={30} strokeWidth={3.5} aria-hidden />
                  ) : (
                    <span className="font-display text-[24px] font-bold" aria-hidden>
                      {i + 1}
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-3 text-balance text-[16px] font-semibold leading-5 decoration-2 underline-offset-4 group-hover:underline">
                    {c.title}
                  </span>
                  {(status || next) && <span className="block text-small text-ink-muted">{status ?? "Next"}</span>}
                </span>
              </button>

              {open && (
                <div
                  className="anim-fade absolute w-[min(300px,100%)] rounded-lg border border-line bg-panel p-4 shadow-pop"
                  style={{ top: y + STOP / 2 + 14, left: `clamp(0px, calc(${x}% - 150px), calc(100% - min(300px, 100%)))` }}
                >
                  {c.summary && <p className="mb-3 text-small text-ink-muted">{c.summary}</p>}
                  <Link
                    href={`/classrooms/${classroomId}/sessions/new?concept=${c.id}`}
                    className={buttonVariants({ variant: "primary", size: "lg", className: "w-full" })}
                  >
                    <Play size={16} fill="currentColor" aria-hidden /> {rating ? "Teach it again" : "Teach this"}
                  </Link>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <span
        aria-hidden
        className="road-stop road-stop-todo absolute"
        style={{ left: `calc(${end.x}% - ${STOP / 2}px)`, top: end.y - STOP / 2 }}
      >
        <Flag size={26} strokeWidth={2.5} />
      </span>
    </div>
  );
}
