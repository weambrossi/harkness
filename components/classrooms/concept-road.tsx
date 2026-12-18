"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, Flag, Play } from "lucide-react";
import { Avatar } from "@/components/avatars/avatar";
import { buttonVariants } from "@/components/ui/button";
import { roadStops } from "@/lib/classrooms/road";
import type { Rating } from "@/lib/scoring/strength";
import type { AvatarSpec } from "@/lib/students/types";
import { cn } from "@/lib/utils";

export type RoadConcept = { id: string; title: string; summary: string; rating: Rating | "untaught"; score: number | null };

const RATING: Record<Rating, { label: string; intensity: number }> = {
  strong: { label: "Strong", intensity: 100 },
  okay: { label: "Okay", intensity: 55 },
  weak: { label: "Weak", intensity: 25 },
};

// Match .road-stop in globals.css.
const STOP = 72;
const STOP_FACE = 60;

/** The class's concepts as stops on a narrow winding road. Any stop can be opened and taught from. */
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
                className={cn("group absolute flex items-center gap-3", labelRight ? "text-left" : "flex-row-reverse text-right")}
                style={{
                  top: y - STOP / 2,
                  height: STOP,
                  ...(labelRight
                    ? { left: `calc(50% + ${x - STOP / 2}px)`, maxWidth: `calc(50% + ${STOP / 2 - x}px)` }
                    : { right: `calc(50% - ${x + STOP / 2}px)`, maxWidth: `calc(50% + ${x + STOP / 2}px)` }),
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
                    <span className={cn("absolute -bottom-1 max-sm:[zoom:0.8]", labelRight ? "right-full mr-1" : "left-full ml-1")} aria-hidden>
                      <Avatar avatar={walker} name="" size={60} state="happy" showBadge={false} />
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
                <span className="min-w-0">
                  <span className="line-clamp-3 text-balance text-[16px] font-semibold leading-5 decoration-2 underline-offset-4 group-hover:underline">
                    {c.title}
                  </span>
                  {(status || next) && <span className="block text-small text-ink-muted">{status ?? "Next"}</span>}
                </span>
              </button>

              {open && (
                <div
                  className="anim-fade absolute w-[min(300px,100%)] rounded-lg border border-line bg-panel p-4 shadow-pop"
                  style={{ top: y + STOP / 2 + 14, left: `clamp(0px, calc(50% + ${x - 150}px), calc(100% - min(300px, 100%)))` }}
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
        style={{ left: `calc(50% + ${end.x - STOP / 2}px)`, top: end.y - STOP_FACE / 2 }}
      >
        <Flag size={26} strokeWidth={2.5} />
      </span>
    </div>
  );
}
