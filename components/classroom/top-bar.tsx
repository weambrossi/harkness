"use client";

import { ChevronLeft, ChevronRight, Mic, MicOff, Volume2, VolumeX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function formatClock(ms: number) {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** Slim top bar: classroom, current concept (Guided), timer, end (DESIGN "Top bar"). */
export function TopBar({
  classroom,
  mode,
  concept,
  conceptIndex,
  conceptCount,
  onConcept,
  remainingMs,
  timerZero,
  onEnd,
  mic,
  sound,
}: {
  classroom: { name: string; color: string };
  mode: "guided" | "open";
  concept?: string;
  conceptIndex: number;
  conceptCount: number;
  onConcept: (index: number) => void;
  remainingMs: number;
  timerZero: boolean;
  onEnd: () => void;
  mic?: { supported: boolean; on: boolean; toggle: () => void };
  sound?: { on: boolean; toggle: () => void };
}) {
  return (
    <header className="relative z-30 flex h-12 shrink-0 items-center gap-4 border-b border-line bg-panel px-4">
      <div className="flex min-w-0 items-center gap-2">
        <span aria-hidden className="h-3.5 w-1.5 shrink-0 rounded-[2px]" style={{ background: classroom.color }} />
        <span className="truncate font-medium">{classroom.name}</span>
      </div>

      {mode === "guided" && concept ? (
        <div className="flex min-w-0 flex-1 items-center justify-center gap-1">
          <button
            type="button"
            aria-label="Previous concept"
            disabled={conceptIndex === 0}
            onClick={() => onConcept(conceptIndex - 1)}
            className="rounded-md p-1 text-ink-muted hover:bg-panel-hover hover:text-ink disabled:opacity-30"
          >
            <ChevronLeft size={16} strokeWidth={1.5} />
          </button>
          <span className="truncate text-body" title={concept}>
            <span className="text-ink-muted">
              Concept {conceptIndex + 1}/{conceptCount}:
            </span>{" "}
            {concept}
          </span>
          <button
            type="button"
            aria-label="Next concept"
            disabled={conceptIndex >= conceptCount - 1}
            onClick={() => onConcept(conceptIndex + 1)}
            className="rounded-md p-1 text-ink-muted hover:bg-panel-hover hover:text-ink disabled:opacity-30"
          >
            <ChevronRight size={16} strokeWidth={1.5} />
          </button>
        </div>
      ) : (
        <div className="flex-1 text-center text-small text-ink-muted">{mode === "open" ? "Open mode" : ""}</div>
      )}

      <div className="flex shrink-0 items-center gap-2">
        {sound && (
          <button
            type="button"
            onClick={sound.toggle}
            aria-label={sound.on ? "Mute student voices" : "Unmute student voices"}
            title={sound.on ? "Mute student voices" : "Unmute student voices"}
            className="rounded-md p-1.5 text-ink-muted hover:bg-panel-hover hover:text-ink"
          >
            {sound.on ? <Volume2 size={16} strokeWidth={1.5} /> : <VolumeX size={16} strokeWidth={1.5} />}
          </button>
        )}
        {mic?.supported && (
          <button
            type="button"
            onClick={mic.toggle}
            aria-label={mic.on ? "Turn microphone off" : "Turn microphone on"}
            title={mic.on ? "Microphone on" : "Microphone off"}
            className={cn("rounded-md p-1.5 hover:bg-panel-hover", mic.on ? "text-ink" : "text-ink-muted")}
          >
            {mic.on ? <Mic size={16} strokeWidth={1.5} /> : <MicOff size={16} strokeWidth={1.5} />}
          </button>
        )}
        <span
          className={cn("text-body tabular-nums", timerZero ? "font-medium text-ink" : "text-ink-muted")}
          aria-live={timerZero ? "polite" : "off"}
        >
          {timerZero ? "Time's up: no new questions" : `⏱ ${formatClock(remainingMs)}`}
        </span>
        <Button variant={timerZero ? "primary" : "secondary"} size="sm" onClick={onEnd}>
          <X size={14} strokeWidth={1.5} /> End session
        </Button>
      </div>
    </header>
  );
}
