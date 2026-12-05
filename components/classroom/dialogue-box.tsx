"use client";

import { useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import { Avatar } from "@/components/avatars/avatar";
import { visibleChars } from "@/lib/speech/typewriter";
import type { AvatarSpec } from "@/lib/students/types";

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Game-style dialogue box (DESIGN "Dialogue box"): portrait pops in, name above,
 * the question types out (in sync with the voice when alignment is available).
 */
export function DialogueBox({
  student,
  text,
  startedAt,
  startTimes,
  speaking,
}: {
  student: { name: string; avatar: AvatarSpec };
  text: string;
  /** When typing should start (ms epoch); null = wait (e.g. audio still loading). */
  startedAt: number | null;
  startTimes?: number[];
  speaking?: boolean;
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
    <div className="anim-slide-up flex gap-4 rounded-lg border border-line bg-panel p-4 shadow-pop" role="dialog" aria-live="polite" aria-label={`${student.name} asks`}>
      <div className="anim-pop shrink-0">
        <Avatar avatar={student.avatar} name={student.name} size={56} showBadge={false} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="mb-1 flex items-center gap-2 text-small font-medium text-ink-muted">
          {student.name}
          {speaking && <Volume2 size={12} strokeWidth={1.5} className="anim-pulse" aria-label="speaking" />}
        </p>
        <p className="text-body">
          “{text.slice(0, shown)}
          <span className="text-transparent">{text.slice(shown)}</span>”
        </p>
      </div>
    </div>
  );
}
