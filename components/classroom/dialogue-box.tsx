"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Volume2 } from "lucide-react";
import { Avatar } from "@/components/avatars/avatar";
import { visibleChars } from "@/lib/speech/typewriter";
import type { AvatarSpec, AvatarState } from "@/lib/students/types";

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Game-style dialogue box (DESIGN "Dialogue box"): portrait pops in, name above,
 * the question types out (in sync with the voice when alignment is available).
 * The Teacher's side of the exchange goes in `children`, under the question.
 */
export function DialogueBox({
  student,
  state,
  text,
  startedAt,
  startTimes,
  speaking,
  action,
  children,
}: {
  student: { name: string; avatar: AvatarSpec };
  state?: AvatarState;
  text: string;
  /** When typing should start (ms epoch); null = wait (e.g. audio still loading). */
  startedAt: number | null;
  startTimes?: number[];
  speaking?: boolean;
  /** A small control beside the student's name. */
  action?: ReactNode;
  children?: ReactNode;
}) {
  const [now, setNow] = useState(() => Date.now());
  const reduce = prefersReducedMotion();
  const shown = reduce ? text.length : startedAt == null ? 0 : visibleChars(text, now - startedAt, { startTimes });

  useEffect(() => {
    if (reduce || shown >= text.length) return;
    let raf = 0;
    const loop = () => {
      setNow(Date.now());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [reduce, shown, text.length]);

  return (
    <section className="anim-slide-up pixel-pop bg-panel" aria-label={`${student.name}'s question`}>
      <div className="flex gap-4 p-4 max-sm:gap-3 max-sm:p-3">
        <div className="anim-pop shrink-0">
          <Avatar avatar={student.avatar} state={state} name={student.name} size={56} showBadge={false} showBubble={false} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex min-h-7 items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-small text-ink-muted">
              <span>
                <span className="font-medium text-ink">{student.name}</span> asks you
              </span>
              {speaking && <Volume2 size={14} strokeWidth={1.5} className="anim-pulse" aria-label="speaking" />}
            </p>
            {action}
          </div>
          <p className="text-body">
            “{text.slice(0, shown)}
            <span className="text-transparent">{text.slice(shown)}</span>”
          </p>
        </div>
      </div>
      {children}
    </section>
  );
}
