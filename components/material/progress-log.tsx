"use client";

import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { MarkerCheck } from "@/components/stationery/marker-check";
import type { ProgressLine } from "@/lib/material/notes";
import { cn } from "@/lib/utils";

/** What the agent is reading and writing right now, line by line. Follows the newest line. */
export function ProgressLog({ lines, className }: { lines: ProgressLine[]; className?: string }) {
  const ref = useRef<HTMLOListElement>(null);
  const follow = useRef(true);

  useEffect(() => {
    const el = ref.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [lines]);

  return (
    <ol
      ref={ref}
      role="log"
      aria-label="What Harkness is doing"
      tabIndex={0}
      // Stop following when the teacher scrolls up to read.
      onScroll={(e) => {
        const el = e.currentTarget;
        follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
      }}
      className={cn("flex max-h-72 flex-col gap-3 overflow-y-auto rounded-md bg-paper px-4 py-3", className)}
    >
      {lines.length === 0 && <li className="text-small text-ink-muted">Waiting for its turn…</li>}
      {lines.map((l) => (
        <li key={l.key} className="anim-fade flex gap-3">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center text-ink">
            {l.done ? <MarkerCheck checked size={18} /> : <Loader2 size={14} className="animate-spin text-ink-muted" aria-hidden />}
          </span>
          <span className="min-w-0 text-small">
            <span className="font-medium text-ink">{l.text}</span>
            {l.detail && <span className="block text-ink-muted">{l.detail}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
