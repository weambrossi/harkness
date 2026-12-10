"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Lightbulb, Mic, MicOff, Send, Volume2, VolumeX } from "lucide-react";
import { endExamAction } from "@/app/actions/exams";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { COURSE } from "@/lib/course/syllabus";
import type { ExamItem } from "@/lib/exam/items";
import { visibleChars } from "@/lib/speech/typewriter";
import { cn } from "@/lib/utils";
import { useExaminerVoice } from "./use-examiner-voice";
import { useSpeech } from "./use-speech";

export type RoomTurn = { id: string; role: "examiner" | "student"; itemId: string | null; text: string; kind: string | null; coaching?: string | null };

function formatClock(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The practice oral exam: examiner asks, the student answers aloud or by typing. */
export function ExamRoom({
  examId,
  items,
  minutes,
  startedAt,
  initialTurns,
  voiceAvailable,
  mock = false,
  mode = "coach",
}: {
  examId: string;
  items: ExamItem[];
  minutes: number;
  startedAt: number;
  initialTurns: RoomTurn[];
  voiceAvailable: boolean;
  /** AI_MOCK: the examiner's lines are canned placeholders, not the real model. */
  mock?: boolean;
  mode?: "coach" | "exam";
}) {
  const [turns, setTurns] = useState(initialTurns);
  const [draft, setDraft] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState(voiceAvailable);
  const [now, setNow] = useState(() => Date.now());
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Dictation appends each spoken phrase to the draft.
  const speech = useSpeech(useCallback((phrase: string) => setDraft((d) => (d ? `${d.trimEnd()} ${phrase}` : phrase)), []));
  const { pause: pauseMic, resume: resumeMic } = speech;
  const { voice, speak, stop } = useExaminerVoice(examId, { onStart: pauseMic, onEnd: resumeMic });

  const lastExaminer = [...turns].reverse().find((t) => t.role === "examiner");
  const [typingFrom, setTypingFrom] = useState<{ id: string; at: number } | null>(null);

  // A new examiner turn: speak it (or just type it out).
  const spokenRef = useRef<string | null>(initialTurns.length > 1 ? (lastExaminer?.id ?? null) : null);
  useEffect(() => {
    if (!lastExaminer || spokenRef.current === lastExaminer.id) return;
    spokenRef.current = lastExaminer.id;

    setTypingFrom({ id: lastExaminer.id, at: Date.now() });
    if (soundOn) void speak(lastExaminer.id);
  }, [lastExaminer, soundOn, speak]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "end" });
  }, [turns.length, waiting]);

  const remainingMs = startedAt + minutes * 60_000 - now;
  const closed = lastExaminer?.kind === "closing";
  const currentItem = items.find((i) => i.id === lastExaminer?.itemId);
  const currentIndex = currentItem ? items.indexOf(currentItem) : -1;

  const send = async () => {
    const text = draft.trim();
    if (!text || waiting || closed) return;
    stop();
    setWaiting(true);
    setError(null);
    try {
      const res = await fetch(`/api/exams/${examId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const body = (await res.json().catch(() => ({}))) as { turns?: RoomTurn[]; error?: string };
      if (!res.ok || !body.turns) {
        setError(body.error ?? "Something went wrong. Try sending again.");
        // The answer may have been saved even if the examiner failed; reload to stay in sync.
        if (res.status === 502)
          setTurns((t) =>
            t.at(-1)?.role === "student" ? t : [...t, { id: `local-${Date.now()}`, role: "student", itemId: lastExaminer?.itemId ?? null, text, kind: null }],
          );
        return;
      }
      setDraft("");
      setTurns((t) => [...t.filter((x) => !x.id.startsWith("local-")), ...body.turns!]);
    } finally {
      setWaiting(false);
    }
  };

  const end = async () => {
    setEnding(true);
    stop();
    await endExamAction(examId);
  };

  return (
    <div className="flex h-full flex-col bg-paper">
      <header className="flex h-12 shrink-0 items-center gap-4 border-b border-line bg-panel px-4">
        <span className="truncate font-medium">
          {COURSE.code} oral exam · {mode === "coach" ? "practice with coaching" : "mock exam"}
        </span>
        <span className="flex-1 truncate text-center text-body">
          {currentItem ? (
            <>
              <span className="text-ink-muted">
                Item {currentIndex + 1}/{items.length}:
              </span>{" "}
              {currentItem.title}
            </>
          ) : lastExaminer ? (
            <span className="text-ink-muted">General question</span>
          ) : null}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          {voiceAvailable && (
            <button
              type="button"
              onClick={() => {
                if (soundOn) stop();
                setSoundOn((s) => !s);
              }}
              aria-label={soundOn ? "Mute the examiner" : "Unmute the examiner"}
              className="rounded-md p-1.5 text-ink-muted hover:bg-panel-hover hover:text-ink"
            >
              {soundOn ? <Volume2 size={16} strokeWidth={1.5} /> : <VolumeX size={16} strokeWidth={1.5} />}
            </button>
          )}
          <span className={cn("tabular-nums text-body", remainingMs <= 0 ? "text-danger" : "text-ink-muted")} aria-label="Time remaining">
            {remainingMs <= 0 ? "Time's up" : formatClock(remainingMs)}
          </span>
          <Button size="sm" variant={closed ? "primary" : "secondary"} onClick={() => (closed ? end() : setConfirmEnd(true))} disabled={ending}>
            {ending ? "Ending…" : "End & get feedback"}
          </Button>
        </div>
      </header>

      {mock && (
        <p className="shrink-0 border-b border-line bg-accent/30 px-4 py-1.5 text-center text-small text-ink">
          Offline test mode: the examiner&apos;s lines are canned placeholders that ignore your answers. Add an OpenRouter key to talk to the real examiner.
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[720px] flex-col gap-5 px-6 py-8">
          {turns.map((t) => (
            <TurnView
              key={t.id}
              turn={t}
              typing={
                typingFrom?.id === t.id
                  ? {
                      from: voice.turnId === t.id && voice.startedAt ? voice.startedAt : typingFrom.at,
                      startTimes: voice.turnId === t.id ? voice.startTimes : undefined,
                      waitForVoice: soundOn && voice.turnId === t.id && voice.active && !voice.startedAt && !voice.failed,
                    }
                  : null
              }
              speaking={voice.turnId === t.id && voice.speaking}
              now={now}
            />
          ))}
          {waiting && <p className="anim-pulse text-small text-ink-muted">The examiner is thinking…</p>}
          <div ref={bottomRef} />
        </div>
      </div>

      <footer className="shrink-0 border-t border-line bg-panel">
        <div className="mx-auto flex max-w-[720px] flex-col gap-2 px-6 py-4">
          {error && <p className="text-small text-danger">{error}</p>}
          {speech.error && <p className="text-small text-danger">{speech.error}</p>}
          {closed ? (
            <p className="text-body text-ink-muted">The examiner has closed the exam. End it to get your feedback.</p>
          ) : (
            <>
              <textarea
                value={draft + (speech.caption ? `${draft ? " " : ""}${speech.caption}` : "")}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder={speech.on ? "Listening… speak your answer, then press Send." : "Type your answer, or turn on the mic and say it."}
                aria-label="Your answer"
                rows={4}
                className="w-full resize-none rounded-md border border-line bg-paper px-3 py-2 text-body text-ink placeholder:text-ink-faint focus:border-focus focus:outline-none"
                disabled={waiting}
              />
              <div className="flex items-center gap-2">
                {speech.supported && (
                  <Button size="sm" onClick={speech.toggle} aria-pressed={speech.on}>
                    {speech.on ? <Mic size={14} strokeWidth={1.5} className="text-danger" /> : <MicOff size={14} strokeWidth={1.5} />}
                    {speech.on ? "Mic on" : "Mic off"}
                  </Button>
                )}
                <span className="flex-1 text-small text-ink-faint">
                  Answer in your own words. {remainingMs <= 0 ? "Time's up: finish your thought, then end." : ""}
                </span>
                <Button size="sm" variant="primary" onClick={send} disabled={waiting || !draft.trim()}>
                  <Send size={14} strokeWidth={1.5} /> Send <kbd className="text-[11px] opacity-60">⌘↵</kbd>
                </Button>
              </div>
            </>
          )}
        </div>
      </footer>

      <Dialog open={confirmEnd} onClose={() => setConfirmEnd(false)} title="End the practice exam?">
        <p className="text-body text-ink-muted">You&apos;ll get written feedback on each item. Items you didn&apos;t reach are marked as not reached.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button onClick={() => setConfirmEnd(false)}>Keep going</Button>
          <Button variant="primary" onClick={end} disabled={ending}>
            {ending ? "Ending…" : "End & get feedback"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function TurnView({
  turn,
  typing,
  speaking,
  now,
}: {
  turn: RoomTurn;
  typing: { from: number; startTimes?: number[]; waitForVoice: boolean } | null;
  speaking: boolean;
  now: number;
}) {
  const coaching =
    turn.role === "examiner" && turn.coaching ? (
      <div className="flex gap-3 rounded-lg border border-line bg-panel px-4 py-3">
        <Lightbulb size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden />
        <div>
          <p className="mb-0.5 text-small font-medium text-ink-muted">Coaching</p>
          <p className="text-body">{turn.coaching}</p>
        </div>
      </div>
    ) : null;
  if (turn.role === "student") {
    return <p className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-lg bg-panel-hover px-4 py-3 text-body">{turn.text}</p>;
  }
  let shown = turn.text.length;
  if (typing && !prefersReducedMotion()) shown = typing.waitForVoice ? 0 : visibleChars(turn.text, now - typing.from, { startTimes: typing.startTimes });
  return (
    <>
      {coaching}
      <div className="flex max-w-[90%] flex-col gap-1">
        <p className="flex items-center gap-2 text-small font-medium text-ink-muted">
          Examiner {speaking && <Volume2 size={12} strokeWidth={1.5} className="anim-pulse" aria-label="speaking" />}
        </p>
        <p className="text-h3 font-normal leading-snug text-ink">
          {turn.text.slice(0, shown)}
          <span className="text-transparent">{turn.text.slice(shown)}</span>
        </p>
      </div>
    </>
  );
}
