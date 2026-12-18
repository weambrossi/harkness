"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, MessageSquareText, Mic, PenLine, SendHorizontal, Undo2 } from "lucide-react";
import { HarknessTable } from "./harkness-table";
import { TopBar } from "./top-bar";
import { DialogueBox } from "./dialogue-box";
import { TranscriptDrawer } from "./transcript-drawer";
import { ReviewDebug } from "./review-debug";
import { WhiteboardPanel } from "./whiteboard-panel";
import { OutlinePanel } from "./outline-panel";
import { useLiveSession } from "./use-live-session";
import { useSpeech, type MicStatus } from "./use-speech";
import { useStudentVoice } from "./use-student-voice";
import { ConfirmDialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { isDeferCommand, isEndCommand, isNextConceptCommand, isNo, isYes, matchCalledName } from "@/lib/speech/nameMatcher";
import { raisedQuestions } from "@/lib/session/machine";
import type { SessionEvent } from "@/lib/session/types";
import type { AvatarSpec } from "@/lib/students/types";

type LiveStudent = { id: string; name: string; avatar: AvatarSpec; hasVoice: boolean };

const SOUND_KEY = "harkness-student-voices";

const MIC_STATUS: Record<MicStatus, string> = {
  off: "",
  starting: "Starting the microphone…",
  listening: "Listening. Just talk, and pause when you're done.",
  hearing: "Hearing you…",
  transcribing: "Writing down what you said…",
  paused: "Mic paused while a student talks.",
};

export function LiveClassroom({
  sessionId,
  classroom,
  concepts,
  students,
  initialEvents,
  outline,
  debug,
}: {
  sessionId: string;
  classroom: { id: string; name: string; color: string };
  concepts: { id: string; title: string }[];
  students: LiveStudent[];
  initialEvents: SessionEvent[];
  outline: string | null;
  debug: boolean;
}) {
  const router = useRouter();
  const live = useLiveSession(sessionId, initialEvents);
  const { state, act } = live;
  const [draft, setDraft] = useState("");
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  /** Seq of a "move on?" suggestion the Teacher waved off with "Not yet". */
  const [dismissedSuggestion, setDismissedSuggestion] = useState<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- per-viewer preference from storage
      if (localStorage.getItem(SOUND_KEY) === "off") setSoundOn(false);
    } catch {}
  }, []);

  const byId = useMemo(() => Object.fromEntries(students.map((s) => [s.id, s])), [students]);
  const names = useMemo(() => Object.fromEntries(students.map((s) => [s.id, s.name])), [students]);
  const calledOn = state.calledOn ? state.questions[state.calledOn] : null;
  const calledStudent = calledOn ? byId[calledOn.studentId] : null;

  /* ───── actions ───── */

  const send = useCallback(
    (text: string, input: "text" | "voice") => {
      const t = text.trim();
      if (!t || state.ended) return;
      if (state.calledOn) act({ type: "answer", questionId: state.calledOn, text: t, input });
      else act({ type: "teach", text: t, input });
    },
    [act, state.calledOn, state.ended],
  );

  const callOn = useCallback(
    (studentId: string, via: "click" | "voice" = "click") => {
      const q = raisedQuestions(state).find((x) => x.studentId === studentId);
      if (q && !state.calledOn) act({ type: "call_on", questionId: q.id, via });
    },
    [act, state],
  );

  const defer = useCallback(() => {
    if (state.calledOn) act({ type: "defer", questionId: state.calledOn });
  }, [act, state.calledOn]);

  const nextConcept = useCallback(() => {
    if (state.mode === "guided" && state.conceptIndex < state.conceptIds.length - 1) act({ type: "concept", index: state.conceptIndex + 1 });
  }, [act, state.mode, state.conceptIndex, state.conceptIds.length]);

  const endSession = useCallback(async () => {
    setEnding(true);
    await act({ type: "end" });
    router.push(`/classrooms/${classroom.id}/sessions/${sessionId}/report`);
  }, [act, router, classroom.id, sessionId]);

  /* ───── voice in ───── */

  const latest = useRef({ state, confirmEnd, send, callOn, endSession, defer, nextConcept });
  useEffect(() => {
    latest.current = { state, confirmEnd, send, callOn, endSession, defer, nextConcept };
  });

  const onUtterance = useCallback(
    (text: string) => {
      const { state: s, confirmEnd: confirming, send: say, callOn: call, endSession: end, defer: park, nextConcept: next } = latest.current;
      if (confirming) {
        if (isYes(text)) end();
        else if (isNo(text)) setConfirmEnd(false);
        return;
      }
      if (isEndCommand(text)) {
        setConfirmEnd(true);
        return;
      }
      if (s.calledOn && isDeferCommand(text)) {
        park();
        return;
      }
      if (!s.calledOn && s.mode === "guided" && isNextConceptCommand(text)) {
        next();
        return;
      }
      if (!s.calledOn) {
        const raised = raisedQuestions(s).map((q) => ({ id: q.studentId, name: names[q.studentId] ?? "" }));
        const id = matchCalledName(text, raised);
        if (id) {
          call(id, "voice");
          return;
        }
      }
      say(text, "voice");
    },
    [names],
  );
  // Destructured so the meter callback ref stays separate from render values.
  const { meter: micMeter, ...speech } = useSpeech(sessionId, onUtterance);

  /* ───── voice out ───── */

  const { pause: pauseMic, resume: resumeMic } = speech;
  const voiceHooks = useMemo(() => ({ onStart: pauseMic, onEnd: resumeMic }), [pauseMic, resumeMic]);
  const { voice, speak, stop: stopVoice } = useStudentVoice(sessionId, voiceHooks);
  const wantsVoice = Boolean(calledOn && calledStudent?.hasVoice && soundOn);

  useEffect(() => {
    if (calledOn && wantsVoice) speak(calledOn.id);
    if (calledOn) inputRef.current?.focus();
    if (!calledOn) stopVoice();
  }, [calledOn?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const voiceForThis = calledOn && voice.questionId === calledOn.id && !voice.failed && wantsVoice;
  const dialogueStart = voiceForThis ? voice.startedAt : calledOn?.calledOnAt ?? null;
  const answering = Boolean(calledOn && draft.trim());

  function submitDraft() {
    // An answer cuts the student off now, not once the server has judged it.
    if (calledOn && draft.trim()) stopVoice();
    send(draft, "text");
    setDraft("");
  }

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    if (!next) stopVoice();
    try {
      localStorage.setItem(SOUND_KEY, next ? "on" : "off");
    } catch {}
  }

  useEffect(() => {
    if (state.ended && !ending) router.replace(`/classrooms/${classroom.id}/sessions/${sessionId}/report`);
  }, [state.ended, ending, router, classroom.id, sessionId]);

  const tableStudents = students.map((s) => ({ id: s.id, name: s.name, avatar: s.avatar, state: live.avatarState(s.id) }));
  const askedCount = Object.values(state.questions).filter((q) => q.calledOnAt).length;
  const lastTeacherLine = [...state.transcript].reverse().find((t) => t.speaker === "teacher");
  const error = live.error ?? speech.error;
  const nextTitle = concepts[state.conceptIndex + 1]?.title;
  const showMoveOn = state.suggestNextSeq != null && state.suggestNextSeq !== dismissedSuggestion && nextTitle && !calledOn;

  return (
    <div className="flex h-dvh flex-col" style={{ "--accent": classroom.color } as React.CSSProperties}>
      <TopBar
        classroom={classroom}
        mode={state.mode}
        concept={concepts[state.conceptIndex]?.title}
        conceptIndex={state.conceptIndex}
        conceptCount={concepts.length}
        onConcept={(index) => act({ type: "concept", index })}
        remainingMs={live.remainingMs}
        timerZero={state.timerZero}
        onEnd={() => setConfirmEnd(true)}
        sound={students.some((s) => s.hasVoice) ? { on: soundOn, toggle: toggleSound } : undefined}
      />

      <main className="relative flex min-h-0 flex-1 flex-col">
        {outline && <OutlinePanel text={outline} />}

        <div className="flex min-h-0 flex-1 items-center justify-center px-3 sm:px-6">
          <HarknessTable
            className="max-h-full max-w-[1100px]"
            avatarSize={88}
            students={tableStudents}
            onStudentClick={(id) => callOn(id, "click")}
            isClickable={(s) => s.state === "raised" && !state.calledOn}
          />
        </div>

        <div className="relative z-20 mx-auto w-full max-w-3xl px-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-6 sm:pb-6">
          {/* Below lg the floating Transcript button would cover the input, so it sits
              above it instead; on phones the Whiteboard edge tab moves here too. */}
          <div className="mb-2 flex justify-end gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setBoardOpen(true)}
              className="flex h-10 items-center gap-2 rounded-md sm:hidden border border-line bg-panel px-3 text-small shadow-pop hover:bg-panel-hover"
            >
              <PenLine size={14} strokeWidth={1.5} /> Whiteboard
            </button>
            <button
              type="button"
              onClick={() => setTranscriptOpen(true)}
              className="flex h-10 items-center gap-2 rounded-md border border-line bg-panel px-3 text-small shadow-pop hover:bg-panel-hover"
              aria-label="Open transcript"
            >
              <MessageSquareText size={14} strokeWidth={1.5} />
              {askedCount > 0 ? `${askedCount} question${askedCount === 1 ? "" : "s"}` : "Transcript"}
            </button>
          </div>
          {calledOn && calledStudent && !answering && (
            <div className="mb-3">
              <DialogueBox
                student={calledStudent}
                text={calledOn.text}
                startedAt={dialogueStart}
                startTimes={voiceForThis ? voice.startTimes : undefined}
                speaking={voiceForThis ? voice.speaking : false}
              />
            </div>
          )}

          {calledOn && calledStudent && (
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={defer}
                title={`${calledStudent.name} will raise it again at the next break`}
                className="flex items-center gap-1.5 rounded-md px-2 py-1 text-small text-ink-muted hover:bg-panel-hover hover:text-ink"
              >
                <Undo2 size={14} strokeWidth={1.5} /> Come back to it
              </button>
            </div>
          )}

          {showMoveOn && (
            <div className="anim-fade mb-3 flex items-center gap-3 rounded-lg border border-line bg-panel px-3 py-2 shadow-pop" role="status">
              <p className="flex-1 text-small">
                <span className="text-ink-muted">Sounds like you&apos;ve covered this. Move on to</span> {nextTitle}?
                {speech.on && <span className="text-ink-muted"> (say “next concept”)</span>}
              </p>
              <button
                type="button"
                onClick={() => setDismissedSuggestion(state.suggestNextSeq)}
                className="rounded-md px-2 py-1 text-small text-ink-muted hover:bg-panel-hover hover:text-ink"
              >
                Not yet
              </button>
              <button
                type="button"
                onClick={nextConcept}
                className="flex items-center gap-1 rounded-md bg-ink px-2.5 py-1 text-small text-paper"
              >
                Move on <ArrowRight size={14} strokeWidth={1.5} />
              </button>
            </div>
          )}

          {speech.on || speech.status === "transcribing" ? (
            <p className="mb-2 flex items-center gap-2 px-1 text-small text-ink-muted">
              <span
                aria-hidden
                className={cn("h-2 w-2 shrink-0 rounded-full", speech.status === "hearing" ? "bg-[var(--accent)]" : "bg-ink-faint")}
              />
              {MIC_STATUS[speech.status]}
            </p>
          ) : (
            !calledOn &&
            lastTeacherLine && (
              <p className="anim-fade mb-2 line-clamp-2 px-1 text-small text-ink-muted" key={lastTeacherLine.eventId}>
                {lastTeacherLine.text}
              </p>
            )
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitDraft();
            }}
            className="flex items-end gap-2 rounded-lg border border-line bg-panel p-2 shadow-pop"
          >
            {speech.supported && (
              <button
                type="button"
                ref={micMeter}
                onClick={speech.toggle}
                disabled={state.ended}
                aria-pressed={speech.on}
                aria-label={speech.on ? "Stop talking (turn microphone off)" : "Talk (turn microphone on)"}
                title={speech.on ? "Microphone on: just talk" : "Teach with your voice"}
                className={cn(
                  "flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-small transition-colors duration-150 disabled:opacity-30",
                  speech.on ? "bg-ink text-paper" : "border border-line text-ink hover:bg-panel-hover",
                )}
                style={speech.on ? { boxShadow: "0 0 0 calc(var(--mic-level, 0) * 6px) color-mix(in srgb, var(--accent) 60%, transparent)" } : undefined}
              >
                <Mic size={16} strokeWidth={1.5} />
                {speech.on ? "Mic on" : "Talk"}
              </button>
            )}
            <textarea
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitDraft();
                }
              }}
              rows={1}
              disabled={state.ended}
              aria-label={calledStudent ? `Answer ${calledStudent.name}` : "Teach"}
              placeholder={
                calledStudent
                  ? `Answer ${calledStudent.name}…`
                  : speech.on
                    ? "Talk, or type here…"
                    : state.transcript.length
                      ? "Keep teaching…"
                      : "Start teaching. Explain the topic as if to a class…"
              }
              className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-body text-ink placeholder:text-ink-faint focus:outline-none"
              style={{ fieldSizing: "content" } as React.CSSProperties}
            />
            <button
              type="submit"
              disabled={!draft.trim() || state.ended}
              aria-label="Send"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-ink text-paper transition-opacity duration-150 disabled:opacity-30"
            >
              <SendHorizontal size={16} strokeWidth={1.5} />
            </button>
          </form>
          {error && (
            <p className="mt-2 text-small text-danger" role="alert">
              {error}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setTranscriptOpen(true)}
          className="absolute bottom-6 right-16 z-20 flex items-center gap-2 rounded-md border border-line bg-panel px-3 py-2 text-small shadow-pop hover:bg-panel-hover max-lg:hidden"
          aria-label="Open transcript"
        >
          <MessageSquareText size={14} strokeWidth={1.5} />
          {askedCount > 0 ? `${askedCount} question${askedCount === 1 ? "" : "s"}` : "Transcript"}
        </button>
      </main>

      <WhiteboardPanel
        open={boardOpen}
        onOpen={() => setBoardOpen(true)}
        onClose={() => setBoardOpen(false)}
        students={tableStudents}
        onStudentClick={(id) => callOn(id, "click")}
        canCall={!state.calledOn}
      />

      <TranscriptDrawer
        open={transcriptOpen}
        onClose={() => setTranscriptOpen(false)}
        transcript={state.transcript}
        questions={state.questions}
        names={names}
        startedAt={state.startedAt}
      />
      {debug && <ReviewDebug events={live.events} names={names} />}

      <ConfirmDialog
        open={confirmEnd}
        onClose={() => setConfirmEnd(false)}
        onConfirm={endSession}
        pending={ending}
        title="End the session?"
        body={
          <>
            {state.timerZero
              ? "Your class will be scored on everything you taught and every question you answered."
              : "There's still time on the clock. Ending now scores what you've covered so far."}
            {speech.on && <span className="mt-2 block text-small">Say “yes” to end or “no” to keep going.</span>}
          </>
        }
        confirmLabel="End and see my score"
      />
    </div>
  );
}
