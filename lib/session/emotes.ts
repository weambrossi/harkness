/**
 * Which emote floats over each student during class. Pure: everything comes
 * from saved events, so an emote always means something that really happened.
 */
import type { EmoteName } from "@/lib/library/emote";
import { openQuestionFor, type LiveState } from "./machine";
import { TUNING } from "./tuning";
import type { SessionEvent } from "./types";

export type StudentEmote = { name: EmoteName; label: string };

const EMOTES = {
  raised: { name: "alert", label: "Has a question" },
  asking: { name: "question", label: "Asking you" },
  thinking: { name: "dots", label: "Thinking" },
  gotIt: { name: "heart", label: "Got it" },
  confused: { name: "scribble", label: "Still confused" },
  parked: { name: "wait", label: "Waiting for you to come back to a question" },
  ignored: { name: "sweat", label: "Put their hand down" },
  lost: { name: "sweat", label: "A bit lost" },
  following: { name: "note", label: "Following along" },
  enjoying: { name: "smile", label: "Enjoying this" },
  sleepy: { name: "sleepy", label: "Nodding off" },
} as const satisfies Record<string, StudentEmote>;

function lastEvent<T extends SessionEvent["type"]>(events: SessionEvent[], type: T, match: (e: Extract<SessionEvent, { type: T }>) => boolean = () => true) {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === type && match(e as Extract<SessionEvent, { type: T }>)) return e as Extract<SessionEvent, { type: T }>;
  }
  return undefined;
}

export function emoteFor(
  studentId: string,
  i: {
    state: LiveState;
    events: SessionEvent[];
    now: number;
    /** The class is reviewing what the Teacher just said. */
    reviewing: boolean;
    /** The Teacher is talking or typing right now, so nobody is bored. */
    teacherBusy: boolean;
  },
): StudentEmote | null {
  const { state, events, now } = i;
  if (state.ended) return null;
  const isTheirs = (questionId: string) => state.questions[questionId]?.studentId === studentId;

  const open = openQuestionFor(state, studentId);
  if (open?.status === "raised") return EMOTES.raised;
  if (open?.status === "called_on") return EMOTES.asking;
  if (open?.status === "answered") return EMOTES.thinking;

  const judged = lastEvent(events, "answer_judged", (e) => isTheirs(e.payload.questionId));
  if (judged && !judged.payload.error && now - judged.at < TUNING.REACTION_MS) return judged.payload.resolved ? EMOTES.gotIt : EMOTES.confused;
  if (open?.status === "deferred") return EMOTES.parked;
  if (state.pendingFollowUps.some((f) => f.studentId === studentId)) return EMOTES.confused;

  const lowered = lastEvent(events, "hand_lowered", (e) => isTheirs(e.payload.questionId));
  if (lowered && now - lowered.at < TUNING.REACTION_MS) return EMOTES.ignored;
  if (i.reviewing) return EMOTES.thinking;

  const seat = state.studentIds.indexOf(studentId);
  const review = lastEvent(events, "review_completed");
  if (review && !review.payload.error && now - review.at < TUNING.REACTION_MS) {
    const candidate = review.payload.candidates.find((c) => c.studentId === studentId);
    if (candidate) return candidate.trigger === "wrong" || candidate.trigger === "unclear" ? EMOTES.lost : null;
    // Every third student shows they're with you, a different third each time.
    if ((seat + review.seq) % 3 === 0) return (seat + review.seq) % 2 ? EMOTES.following : EMOTES.enjoying;
    return null;
  }

  const lastHeard = state.transcript.at(-1)?.at ?? state.startedAt;
  if (!i.teacherBusy && !state.calledOn && now - lastHeard > TUNING.SLEEPY_AFTER_MS && seat % 3 === 1) return EMOTES.sleepy;
  return null;
}
