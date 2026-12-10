"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AudioLines, Check, Circle, Hand, Keyboard, Lightbulb, Mic, MicOff, Send, SkipForward, Volume2, VolumeX } from "lucide-react";
import { endExamAction } from "@/app/actions/exams";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { RoadmapStep } from "@/db/schema";
import { COURSE } from "@/lib/course/syllabus";
import type { ExamItem } from "@/lib/exam/items";
import { visibleChars } from "@/lib/speech/typewriter";
import { cn } from "@/lib/utils";
import { browserVoiceSupported, useExaminerVoice } from "./use-examiner-voice";
import { ProfessorAvatar } from "./professor-avatar";
import { useScribe } from "./use-scribe";

export type RoomTurn = { id: string; role: "examiner" | "student"; itemId: string | null; text: string; kind: string | null; coaching?: string | null };

/** In Talk mode, send the answer this long after the last words were heard… */
const SILENCE_MS = 2_500;
/** …or sooner when the transcriber is confident you've finished your turn. */
const QUICK_SILENCE_MS = 1_000;
const TURN_DONE_PROBABILITY = 0.8;
/** Start showing the "about to send" bar after this much silence. */
const SILENCE_WARN_MS = 400;

/** Words the student said that the examiner didn't: tells real barge-in from his own voice echoing into the mic. */
function isStudentSpeech(heard: string, examinerText: string): boolean {
  const words = heard.toLowerCase().match(/[a-z']+/g) ?? [];
  if (words.length < 3) return false;
  const his = new Set(examinerText.toLowerCase().match(/[a-z']+/g) ?? []);
  const echoed = words.filter((w) => his.has(w)).length;
  return echoed / words.length < 0.5;
}

/** Remember which examiner turns have been said aloud, per exam, across reloads. */
function saidKey(examId: string) {
  return `harkness:said:${examId}`;
}

/** Grows text toward its target a few characters per frame, so live captions flow instead of jumping. */
function useSmoothText(target: string): string {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);
  useEffect(() => {
    let raf = 0;
    const step = () => {
      const cur = shownRef.current;
      let next: string;
      if (!target.startsWith(cur)) {
        // The transcriber revised a word: keep what still matches, then grow.
        let i = 0;
        while (i < cur.length && cur[i] === target[i]) i++;
        next = target.slice(0, i);
      } else {
        const behind = target.length - cur.length;
        next = target.slice(0, cur.length + Math.max(1, Math.ceil(behind / 6)));
      }
      shownRef.current = next;
      setShown(next);
      if (next !== target) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return shown;
}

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
  initialRoadmap = [],
}: {
  examId: string;
  items: ExamItem[];
  minutes: number;
  startedAt: number;
  initialTurns: RoomTurn[];
  /** An ElevenLabs voice is configured (otherwise Talk mode uses the browser's voice). */
  voiceAvailable: boolean;
  /** AI_MOCK: the examiner's lines are canned placeholders, not the real model. */
  mock?: boolean;
  mode?: "coach" | "exam";
  initialRoadmap?: RoadmapStep[];
}) {
  const [turns, setTurns] = useState(initialTurns);
  const [roadmap, setRoadmap] = useState(initialRoadmap);
  const [draft, setDraft] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState(voiceAvailable);
  // Talking is the default; typing is the option. `live` = the conversation has been started with a click.
  const [talk, setTalk] = useState(true);
  const [live, setLive] = useState(false);
  const [hold, setHold] = useState(false);
  const [canSpeak, setCanSpeak] = useState(voiceAvailable);
  const [now, setNow] = useState(() => Date.now());
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection needs the browser
    if (!voiceAvailable && browserVoiceSupported()) setCanSpeak(true);
  }, [voiceAvailable]);

  // Dictation appends each spoken phrase to the draft.
  const speech = useScribe(useCallback((phrase: string) => setDraft((d) => (d ? `${d.trimEnd()} ${phrase}` : phrase)), []));
  const { pause: pauseMic, resume: resumeMic, duck: duckMic } = speech;

  // While he speaks, the mic only listens for the student talking over him (barge-in).
  const speakingTextRef = useRef("");
  const stopRef = useRef<() => void>(() => {});
  const onVoiceStart = useCallback(
    () => duckMic({ isStudent: (heard) => isStudentSpeech(heard, speakingTextRef.current), onBargeIn: () => stopRef.current() }),
    [duckMic],
  );
  const { voice, speak, stop, level } = useExaminerVoice(examId, { onStart: onVoiceStart, onEnd: resumeMic });
  useEffect(() => {
    stopRef.current = stop;
  }, [stop]);

  const lastExaminer = [...turns].reverse().find((t) => t.role === "examiner");

  // Turns already said aloud (kept across reloads), so nothing a button does
  // ever makes him repeat a question.
  const saidRef = useRef<Set<string> | null>(null);
  const said = useCallback(() => {
    if (!saidRef.current) {
      try {
        saidRef.current = new Set(JSON.parse(localStorage.getItem(saidKey(examId)) ?? "[]") as string[]);
      } catch {
        saidRef.current = new Set();
      }
    }
    return saidRef.current;
  }, [examId]);
  const sayAloud = useCallback(
    (turn: RoomTurn) => {
      const set = said();
      set.add(turn.id);
      try {
        localStorage.setItem(saidKey(examId), JSON.stringify([...set].slice(-50)));
      } catch {
        // Private mode: remembering for this page is enough.
      }
      speakingTextRef.current = turn.text;
      void speak(turn.id, turn.text);
    },
    [speak, said, examId],
  );

  // A new examiner turn: say it once. Its full text is on screen straight away
  // so the student can read along; before Talk is started it just waits.
  const [handledId, setHandledId] = useState<string | null>(null);
  useEffect(() => {
    if (!lastExaminer || handledId === lastExaminer.id) return;
    const alreadySaid = said().has(lastExaminer.id);
    if (!alreadySaid && talk && !live) return;
    setHandledId(lastExaminer.id);
    if (alreadySaid) return;
    if (soundOn) sayAloud(lastExaminer);
    else if (talk) resumeMic();
  }, [lastExaminer, handledId, soundOn, sayAloud, said, talk, live, resumeMic]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "end" });
  }, [turns.length, waiting, talk, draft]);

  const remainingMs = startedAt + minutes * 60_000 - now;
  const closed = lastExaminer?.kind === "closing";
  const currentItem = items.find((i) => i.id === lastExaminer?.itemId);
  const currentIndex = currentItem ? items.indexOf(currentItem) : -1;
  const latestCoaching = [...turns].reverse().find((t) => t.role === "examiner" && t.coaching);

  const send = async (override?: string) => {
    const text = (override ?? draft).trim();
    if (!text || waiting || closed) return;
    stop();
    if (talk) pauseMic();
    setWaiting(true);
    setError(null);
    try {
      const res = await fetch(`/api/exams/${examId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const body = (await res.json().catch(() => ({}))) as { turns?: RoomTurn[]; roadmap?: RoadmapStep[]; error?: string };
      if (!res.ok || !body.turns) {
        setError(body.error ?? "Something went wrong. Try sending again.");
        if (talk) resumeMic();
        // The answer may have been saved even if the examiner failed; reload to stay in sync.
        if (res.status === 502)
          setTurns((t) =>
            t.at(-1)?.role === "student" ? t : [...t, { id: `local-${Date.now()}`, role: "student", itemId: lastExaminer?.itemId ?? null, text, kind: null }],
          );
        return;
      }
      setDraft("");
      setTurns((t) => [...t.filter((x) => !x.id.startsWith("local-")), ...body.turns!]);
      if (body.roadmap) setRoadmap(body.roadmap);
    } finally {
      setWaiting(false);
    }
  };

  /* ── Talk mode: the examiner speaks, then listens, then sends when you stop talking. ── */

  const startTalk = () => {
    setTalk(true);
    setLive(true);
    setHold(false);
    setSoundOn(true);
    speech.setListening(true);
    // This click is the user gesture browsers need before playing audio.
    // Say the current question only if he hasn't said it yet.
    if (lastExaminer && turns.at(-1)?.id === lastExaminer.id && !closed && !said().has(lastExaminer.id)) {
      setHandledId(lastExaminer.id);
      sayAloud(lastExaminer);
    }
  };

  const stopTalk = () => {
    setTalk(false);
    setLive(false);
    stop();
    speech.setListening(false);
  };

  /** Skip: stop his voice, keep the question on screen, and listen. Never replays it. */
  const interrupt = () => {
    stop();
    resumeMic();
  };

  const sendSpoken = () => {
    // Fold in anything still being transcribed, then send it.
    const pending = speech.caption.trim();
    speech.flush();
    void send(pending ? `${draft.trimEnd()} ${pending}`.trim() : undefined);
  };

  // Latest values for the silence timer, without restarting it every render.
  const { lastHeard, turnProbability } = speech;
  const latest = useRef({ draft, caption: speech.caption, waiting, closed, hold, speaking: voice.active, sendSpoken });
  useEffect(() => {
    latest.current = { draft, caption: speech.caption, waiting, closed, hold, speaking: voice.active, sendSpoken };
  });
  useEffect(() => {
    if (!talk) return;
    const t = setInterval(() => {
      const l = latest.current;
      if (l.waiting || l.closed || l.hold || l.speaking) return;
      const heard = lastHeard();
      if (!heard || !(l.draft.trim() || l.caption.trim())) return;
      const quiet = Date.now() - heard;
      if (quiet >= SILENCE_MS || (quiet >= QUICK_SILENCE_MS && turnProbability() >= TURN_DONE_PROBABILITY)) l.sendSpoken();
    }, 100);
    return () => clearInterval(t);
  }, [talk, lastHeard, turnProbability]);

  const end = async () => {
    setEnding(true);
    stopTalk();
    await endExamAction(examId);
  };

  const heardAgo = now - speech.lastHeard();
  const hasSpoken = !!(draft.trim() || speech.caption.trim());
  const talkState: "speaking" | "thinking" | "listening" | "idle" | "start" = !live
    ? "start"
    : voice.active
      ? "speaking"
      : waiting
        ? "thinking"
        : speech.on
          ? "listening"
          : "idle";
  const sendAfter = turnProbability() >= TURN_DONE_PROBABILITY ? QUICK_SILENCE_MS : SILENCE_MS;
  const sendProgress =
    talk && talkState === "listening" && hasSpoken && !hold && heardAgo > SILENCE_WARN_MS ? Math.min(1, (heardAgo - SILENCE_WARN_MS) / (sendAfter - SILENCE_WARN_MS)) : 0;
  const spokenDraft = useSmoothText(talk ? `${draft}${speech.caption ? `${draft ? " " : ""}${speech.caption}` : ""}` : "");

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
          {canSpeak && !talk && (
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

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 justify-center border-b border-line bg-panel py-4">
            <ProfessorAvatar speaking={voice.speaking} level={level} listening={talkState === "listening"} className="h-[clamp(140px,26vh,260px)]" />
          </div>
          {/* Transcript */}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto flex max-w-[720px] flex-col gap-5 px-6 py-8">
              {turns.map((t) => (
                <TurnView
                  key={t.id}
                  turn={t}
                  showCoaching={mode === "coach"}
                  spokenChars={
                    voice.turnId === t.id && voice.active
                      ? voice.startedAt
                        ? visibleChars(t.text, now - voice.startedAt, { startTimes: voice.startTimes })
                        : 0
                      : null
                  }
                  speaking={voice.turnId === t.id && voice.speaking}
                />
              ))}
              {talk && hasSpoken && (
                <p className="anim-fade ml-auto max-w-[85%] whitespace-pre-wrap rounded-lg bg-panel-hover px-4 py-3 text-body">
                  {spokenDraft.slice(0, draft.length)}
                  <span className="text-ink-muted">{spokenDraft.slice(draft.length)}</span>
                </p>
              )}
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
              ) : talk ? (
                <TalkBar
                  state={talkState}
                  canTalk={speech.supported}
                  onStart={startTalk}
                  hold={hold}
                  hasSpoken={hasSpoken}
                  sendProgress={sendProgress}
                  onInterrupt={interrupt}
                  onSend={sendSpoken}
                  onHold={() => setHold((h) => !h)}
                  onType={stopTalk}
                />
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
                    placeholder={speech.on ? "Listening… speak your answer, then press Send." : "Type your answer, or press Talk to have a spoken conversation."}
                    aria-label="Your answer"
                    rows={4}
                    className="w-full resize-none rounded-md border border-line bg-paper px-3 py-2 text-body text-ink placeholder:text-ink-faint focus:border-focus focus:outline-none"
                    disabled={waiting}
                  />
                  <div className="flex items-center gap-2">
                    {speech.supported && (
                      <Button size="sm" variant="primary" onClick={startTalk}>
                        <AudioLines size={14} strokeWidth={1.5} /> Talk
                      </Button>
                    )}
                    {speech.supported && (
                      <Button size="sm" onClick={speech.toggle} aria-pressed={speech.on}>
                        {speech.on ? <Mic size={14} strokeWidth={1.5} className="text-danger" /> : <MicOff size={14} strokeWidth={1.5} />}
                        {speech.on ? "Dictating" : "Dictate"}
                      </Button>
                    )}
                    <span className="flex-1 text-small text-ink-faint">
                      {remainingMs <= 0 ? "Time's up: finish your thought, then end." : "Answer in your own words."}
                    </span>
                    <Button size="sm" variant="primary" onClick={() => void send()} disabled={waiting || !draft.trim()}>
                      <Send size={14} strokeWidth={1.5} /> Send <kbd className="text-[11px] opacity-60">⌘↵</kbd>
                    </Button>
                  </div>
                </>
              )}
            </div>
          </footer>
        </div>

        {mode === "coach" && (
          <aside className="hidden w-[340px] shrink-0 flex-col overflow-y-auto border-l border-line bg-panel lg:flex" aria-label="Coaching">
            <CoachPanel coaching={latestCoaching?.coaching ?? null} roadmap={roadmap} items={items} currentItemId={currentItem?.id ?? null} />
          </aside>
        )}
      </div>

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

/** Talk mode controls: a status orb, what it's doing, and the few buttons you need. */
function TalkBar({
  state,
  canTalk,
  onStart,
  hold,
  hasSpoken,
  sendProgress,
  onInterrupt,
  onSend,
  onHold,
  onType,
}: {
  state: "speaking" | "thinking" | "listening" | "idle" | "start";
  canTalk: boolean;
  onStart: () => void;
  hold: boolean;
  hasSpoken: boolean;
  sendProgress: number;
  onInterrupt: () => void;
  onSend: () => void;
  onHold: () => void;
  onType: () => void;
}) {
  if (state === "start") {
    return (
      <div className="flex items-center gap-3">
        <p className="flex-1 text-body text-ink-muted">
          {canTalk ? "Talk it through out loud, like the real exam. Your browser will ask to use the microphone." : "This browser can't record audio. Type your answers instead."}
        </p>
        {canTalk && (
          <Button variant="primary" onClick={onStart}>
            <AudioLines size={16} strokeWidth={1.5} /> Start talking
          </Button>
        )}
        <Button onClick={onType}>
          <Keyboard size={16} strokeWidth={1.5} /> Type instead
        </Button>
      </div>
    );
  }
  const label =
    state === "speaking"
      ? "Examiner is speaking"
      : state === "thinking"
        ? "Thinking…"
        : state === "listening"
          ? hold
            ? "Listening. Take your time, then press Send"
            : hasSpoken
              ? sendProgress > 0
                ? "Sending when you stop…"
                : "Listening…"
              : "Your turn: start talking"
          : "Mic is off";
  return (
    <div className="flex items-center gap-4">
      <div className="relative flex h-12 w-12 shrink-0 items-center justify-center" aria-hidden>
        <span
          className={cn(
            "absolute inset-0 rounded-full transition-colors",
            state === "speaking" ? "anim-pulse bg-ink" : state === "listening" ? "anim-pulse bg-accent" : state === "thinking" ? "anim-pulse bg-line" : "bg-line",
          )}
        />
        {state === "speaking" ? (
          <Volume2 size={18} strokeWidth={1.5} className="relative text-paper" />
        ) : (
          <Mic size={18} strokeWidth={1.5} className="relative text-ink" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-body font-medium" aria-live="polite">
          {label}
        </p>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-ink transition-[width] duration-200" style={{ width: `${Math.round(sendProgress * 100)}%` }} />
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {state === "speaking" ? (
          <Button size="sm" onClick={onInterrupt}>
            <SkipForward size={14} strokeWidth={1.5} /> Skip
          </Button>
        ) : (
          <>
            <Button size="sm" onClick={onHold} aria-pressed={hold} disabled={state === "thinking"}>
              <Hand size={14} strokeWidth={1.5} /> {hold ? "Auto-send" : "Hold"}
            </Button>
            <Button size="sm" variant="primary" onClick={onSend} disabled={!hasSpoken || state === "thinking"}>
              <Send size={14} strokeWidth={1.5} /> Send
            </Button>
          </>
        )}
        <Button size="sm" onClick={onType} aria-label="Stop talking and type instead">
          <Keyboard size={14} strokeWidth={1.5} />
        </Button>
      </div>
    </div>
  );
}

/** Right panel: the latest coaching note and the prep roadmap built from it. */
function CoachPanel({ coaching, roadmap, items, currentItemId }: { coaching: string | null; roadmap: RoadmapStep[]; items: ExamItem[]; currentItemId: string | null }) {
  const groups = [...items.map((i) => ({ id: i.id, title: i.title })), { id: "general", title: "Across your items" }]
    .map((g) => ({ ...g, steps: roadmap.filter((s) => s.itemId === g.id) }))
    .filter((g) => g.steps.length);
  const done = roadmap.filter((s) => s.done).length;
  return (
    <div className="flex flex-col gap-6 p-5">
      <section>
        <h2 className="mb-2 flex items-center gap-2 text-label text-ink-muted">
          <Lightbulb size={14} strokeWidth={1.5} aria-hidden /> Coaching
        </h2>
        {coaching ? (
          <p key={coaching} className="anim-fade text-body">
            {coaching}
          </p>
        ) : (
          <p className="text-small text-ink-faint">After each answer you&apos;ll get a quick note here on what worked and the one thing to fix.</p>
        )}
      </section>

      <section>
        <h2 className="mb-2 flex items-center justify-between text-label text-ink-muted">
          <span>Roadmap</span>
          {roadmap.length > 0 && (
            <span className="tabular-nums">
              {done}/{roadmap.length} done
            </span>
          )}
        </h2>
        {groups.length === 0 ? (
          <p className="text-small text-ink-faint">The fixes from your coaching collect here as a checklist, and get ticked off when you nail them.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {groups.map((g) => (
              <div key={g.id}>
                <p className={cn("mb-1 truncate text-small font-medium", g.id === currentItemId ? "text-ink" : "text-ink-muted")}>{g.title}</p>
                <ul className="flex flex-col gap-1.5">
                  {g.steps.map((s, i) => (
                    <li key={`${s.text}-${i}`} className="flex gap-2 text-body">
                      {s.done ? (
                        <Check size={16} strokeWidth={2} className="mt-0.5 shrink-0 text-ink-muted" aria-label="done" />
                      ) : (
                        <Circle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-ink-faint" aria-label="to do" />
                      )}
                      <span className={cn(s.done && "text-ink-muted line-through")}>{s.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function TurnView({
  turn,
  showCoaching,
  spokenChars,
  speaking,
}: {
  turn: RoomTurn;
  showCoaching: boolean;
  /** While he's saying this turn: how many characters he has said so far (null = not being said). */
  spokenChars: number | null;
  speaking: boolean;
}) {
  if (turn.role === "student") {
    return <p className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-lg bg-panel-hover px-4 py-3 text-body">{turn.text}</p>;
  }
  // The whole question is there to read; the part he has said is darker, to follow along. Whole words only.
  let said = turn.text.length;
  if (spokenChars != null) {
    said = Math.min(turn.text.length, spokenChars);
    const space = turn.text.indexOf(" ", said);
    if (said > 0) said = space === -1 ? turn.text.length : space;
  }
  return (
    <>
      {/* On narrow screens there's no side panel, so coaching stays inline. */}
      {showCoaching && turn.coaching && (
        <div className="flex gap-3 rounded-lg border border-line bg-panel px-4 py-3 lg:hidden">
          <Lightbulb size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden />
          <p className="text-body">{turn.coaching}</p>
        </div>
      )}
      <div className="flex max-w-[90%] flex-col gap-1">
        <p className="flex items-center gap-2 text-small font-medium text-ink-muted">
          Examiner {speaking && <Volume2 size={12} strokeWidth={1.5} className="anim-pulse" aria-label="speaking" />}
        </p>
        <p className="text-h3 font-normal leading-snug">
          <span className="text-ink">{turn.text.slice(0, said)}</span>
          <span className="text-ink-faint transition-colors">{turn.text.slice(said)}</span>
        </p>
      </div>
    </>
  );
}
