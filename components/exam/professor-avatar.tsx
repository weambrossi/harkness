"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** How far the jaw drops when fully open, as a share of the image height (≈22 px of the 1404 px original). */
const MAX_DROP = 0.0157;

/**
 * The examiner as a cut-out, South Park style: the jaw is a separate layer
 * (everything below the mouth line) that drops while he talks, showing the
 * mouth behind it. Driven by the voice's loudness when we can read it, or a
 * steady flap when we can't (the browser's own voice).
 */
export function ProfessorAvatar({ speaking, level, listening, className }: { speaking: boolean; level: () => number | null; listening?: boolean; className?: string }) {
  const jawRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    let raf = 0;
    let open = 0;
    const tick = (t: number) => {
      let target = 0;
      if (speaking) {
        const l = level();
        // Loud = open; quantise a little so it snaps like a cut-out puppet.
        target = l == null ? (Math.sin(t / 55) > 0 ? 0.8 : 0.1) : l > 0.06 ? Math.min(1, Math.round(l * 4) / 3) : 0;
      }
      open += (target - open) * 0.6;
      if (jawRef.current) jawRef.current.style.transform = `translateY(${(open * MAX_DROP * 100).toFixed(3)}%)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [speaking, level]);

  return (
    <div
      className={cn("relative aspect-[800/1003] overflow-hidden rounded-xl border-2 transition-colors", listening ? "border-accent" : "border-line", className)}
      aria-label={speaking ? "The examiner is speaking" : "The examiner"}
      role="img"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- two stacked layers, no layout shift to optimise */}
      <img src="/examiner/kissel-base.jpg" alt="" className="absolute inset-0 h-full w-full select-none" draggable={false} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={jawRef} src="/examiner/kissel-jaw.png" alt="" className="absolute inset-0 h-full w-full select-none will-change-transform" draggable={false} />
    </div>
  );
}
