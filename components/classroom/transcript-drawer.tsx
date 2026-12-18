"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { LiveQuestion, TranscriptEntry } from "@/lib/session/types";
import { cn } from "@/lib/utils";

function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const STATUS_LABEL: Partial<Record<LiveQuestion["status"], string>> = {
  resolved: "✓ resolved",
  unresolved: "? still confused",
  expired: "hand went down",
  deferred: "parked for later",
};

/** The full transcript, opened from the question stack (DESIGN "question stack"). */
export function TranscriptDrawer({
  open,
  onClose,
  transcript,
  questions,
  names,
  startedAt,
  speakingNow,
}: {
  open: boolean;
  onClose: () => void;
  transcript: TranscriptEntry[];
  questions: Record<string, LiveQuestion>;
  names: Record<string, string>;
  startedAt: number;
  /** What the Teacher is saying at this moment. */
  speakingNow?: string;
}) {
  const listRef = useRef<HTMLOListElement>(null);

  // Follow the conversation as it grows.
  useEffect(() => {
    const list = listRef.current;
    if (open && list) list.scrollTop = list.scrollHeight;
  }, [open, transcript.length, speakingNow]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <aside
      aria-hidden={!open}
      className={cn(
        "fixed bottom-0 right-0 top-12 z-40 flex w-[min(92vw,420px)] flex-col border-l border-line bg-panel shadow-pop transition-transform duration-180 ease-out",
        open ? "translate-x-0" : "pointer-events-none translate-x-full",
      )}
    >
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-h3">Transcript</h2>
        <button type="button" onClick={onClose} aria-label="Close transcript" className="p-1 text-ink-muted hover:bg-panel-hover hover:text-ink">
          <X size={16} strokeWidth={1.5} />
        </button>
      </div>
      <ol ref={listRef} className="flex-1 overflow-y-auto px-4 py-3">
        {transcript.length === 0 && !speakingNow && <li className="text-small text-ink-muted">Nothing said yet.</li>}
        {transcript.map((t) => {
          const isTeacher = t.speaker === "teacher";
          const name = isTeacher ? "You" : names[(t.speaker as { studentId: string }).studentId] ?? "Student";
          const q = t.questionId ? questions[t.questionId] : undefined;
          return (
            <li key={t.eventId} className="mb-3">
              <p className="text-small text-ink-muted">
                <span className="font-medium text-ink">{name}</span>
                {t.role === "answer" && " · answer"}
                {t.role === "question" && q?.parentQuestionId && " · follow-up"}
                <span className="ml-2 tabular-nums text-ink-faint">{clock(t.at - startedAt)}</span>
              </p>
              <p className={cn("text-body", !isTeacher && "italic")}>{t.text}</p>
              {t.role === "question" && q && STATUS_LABEL[q.status] && (
                <p className="text-small text-ink-muted">{STATUS_LABEL[q.status]}</p>
              )}
            </li>
          );
        })}
        {speakingNow && (
          <li className="mb-3">
            <p className="text-small text-ink-muted">
              <span className="font-medium text-ink">You</span> · talking now
            </p>
            <p className="text-body text-ink-muted">{speakingNow}</p>
          </li>
        )}
      </ol>
    </aside>
  );
}
