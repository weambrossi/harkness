/**
 * The live session state machine (docs/TASKS.md "Live session state machine").
 * Pure: (state, event) → state. The server validates actions against it before
 * appending events; the client folds the same events to render.
 */
import { TUNING } from "./tuning";
import type {
  ClassEnergy,
  LiveAction,
  LiveQuestion,
  PendingFollowUp,
  SessionEvent,
  SessionMode,
  TranscriptEntry,
} from "./types";

export type LiveState = {
  mode: SessionMode;
  energy: ClassEnergy;
  startedAt: number;
  timerEndsAt: number;
  conceptIds: string[];
  studentIds: string[];
  conceptIndex: number;
  timerZero: boolean;
  ended: boolean;
  lastSeq: number;
  /** Highest teacher_utterance seq already covered by a review. */
  reviewedUpToSeq: number;
  questions: Record<string, LiveQuestion>;
  /** Question order (by raise time). */
  questionOrder: string[];
  transcript: TranscriptEntry[];
  /** The question currently called on and awaiting an answer. */
  calledOn: string | null;
  pendingFollowUps: PendingFollowUp[];
  /** Guided: seq of the review that suggested moving on, until the concept changes. */
  suggestNextSeq: number | null;
};

export function emptyState(): LiveState {
  return {
    mode: "guided",
    energy: "engaged",
    startedAt: 0,
    timerEndsAt: 0,
    conceptIds: [],
    studentIds: [],
    conceptIndex: 0,
    timerZero: false,
    ended: false,
    lastSeq: 0,
    reviewedUpToSeq: 0,
    questions: {},
    questionOrder: [],
    transcript: [],
    calledOn: null,
    pendingFollowUps: [],
    suggestNextSeq: null,
  };
}

export function reduce(state: LiveState, event: SessionEvent): LiveState {
  if (event.seq <= state.lastSeq) return state; // idempotent replay
  const s: LiveState = { ...state, lastSeq: event.seq };

  switch (event.type) {
    case "session_started": {
      const p = event.payload;
      return { ...s, mode: p.mode, energy: p.energy ?? "engaged", startedAt: event.at, timerEndsAt: p.timerEndsAt, conceptIds: p.conceptIds, studentIds: p.studentIds };
    }
    case "concept_changed":
      return { ...s, conceptIndex: event.payload.index, suggestNextSeq: null };

    case "teacher_utterance": {
      const p = event.payload;
      const entry: TranscriptEntry = {
        eventId: event.id,
        seq: event.seq,
        at: event.at,
        speaker: "teacher",
        text: p.text,
        role: p.role,
        questionId: p.questionId,
      };
      let questions = s.questions;
      let calledOn = s.calledOn;
      if (p.role === "answer" && p.questionId && questions[p.questionId]) {
        questions = {
          ...questions,
          [p.questionId]: { ...questions[p.questionId], status: "answered", answer: p.text, answeredAt: event.at },
        };
        if (calledOn === p.questionId) calledOn = null;
      }
      return { ...s, transcript: [...s.transcript, entry], questions, calledOn };
    }

    case "review_completed": {
      const reviewedUpToSeq = Math.max(s.reviewedUpToSeq, event.payload.coversUpToSeq);
      const canAdvance = s.mode === "guided" && s.conceptIndex < s.conceptIds.length - 1;
      return { ...s, reviewedUpToSeq, suggestNextSeq: event.payload.topicEnded && canAdvance ? event.seq : s.suggestNextSeq };
    }

    case "hand_raised": {
      const p = event.payload;
      const q: LiveQuestion = {
        id: p.questionId,
        studentId: p.studentId,
        text: p.text,
        trigger: p.trigger,
        isHint: p.isHint,
        conceptId: p.conceptId,
        parentQuestionId: p.parentQuestionId,
        status: "raised",
        raisedAt: event.at,
      };
      return {
        ...s,
        questions: { ...s.questions, [q.id]: q },
        questionOrder: [...s.questionOrder, q.id],
        pendingFollowUps: p.parentQuestionId
          ? s.pendingFollowUps.filter((f) => f.parentQuestionId !== p.parentQuestionId)
          : s.pendingFollowUps,
      };
    }

    case "hand_lowered": {
      const q = s.questions[event.payload.questionId];
      if (!q || q.status !== "raised") return s;
      return { ...s, questions: { ...s.questions, [q.id]: { ...q, status: "expired", loweredAt: event.at } } };
    }

    case "called_on": {
      const q = s.questions[event.payload.questionId];
      if (!q || q.status !== "raised") return s;
      return {
        ...s,
        calledOn: q.id,
        questions: { ...s.questions, [q.id]: { ...q, status: "called_on", calledOnAt: event.at } },
      };
    }

    case "question_deferred": {
      const q = s.questions[event.payload.questionId];
      if (!q || q.status !== "called_on") return s;
      return {
        ...s,
        calledOn: s.calledOn === q.id ? null : s.calledOn,
        questions: { ...s.questions, [q.id]: { ...q, status: "deferred", deferredAt: event.at } },
      };
    }

    case "hand_reraised": {
      const q = s.questions[event.payload.questionId];
      if (!q || q.status !== "deferred") return s;
      return { ...s, questions: { ...s.questions, [q.id]: { ...q, status: "raised", raisedAt: event.at } } };
    }

    case "student_spoke": {
      const q = s.questions[event.payload.questionId];
      if (!q) return s;
      const entry: TranscriptEntry = {
        eventId: event.id,
        seq: event.seq,
        at: event.at,
        speaker: { studentId: q.studentId },
        text: event.payload.text,
        role: "question",
        questionId: q.id,
      };
      return { ...s, transcript: [...s.transcript, entry] };
    }

    case "answer_judged": {
      const p = event.payload;
      const q = s.questions[p.questionId];
      if (!q) return s;
      return {
        ...s,
        questions: {
          ...s.questions,
          [q.id]: { ...q, status: p.resolved ? "resolved" : "unresolved", resolved: p.resolved, stillConfusedAbout: p.stillConfusedAbout },
        },
      };
    }

    case "follow_up_queued": {
      const p = event.payload;
      if (s.pendingFollowUps.some((f) => f.studentId === p.studentId)) return s; // one per student
      return {
        ...s,
        pendingFollowUps: [
          ...s.pendingFollowUps,
          { parentQuestionId: p.questionId, studentId: p.studentId, stillConfusedAbout: p.stillConfusedAbout, queuedAt: event.at, queuedSeq: event.seq },
        ],
      };
    }

    case "timer_zero":
      // SPEC §4: no new hands after timer zero, but hands already up, parked
      // questions and queued follow-ups can all still be taken.
      return { ...s, timerZero: true };

    case "session_ended": {
      const questions = { ...s.questions };
      for (const id of Object.keys(questions)) {
        if (questions[id].status === "raised") questions[id] = { ...questions[id], status: "expired", loweredAt: event.at };
      }
      return { ...s, ended: true, calledOn: null, questions };
    }
  }
}

export function replay(events: SessionEvent[], from: LiveState = emptyState()): LiveState {
  return [...events].sort((a, b) => a.seq - b.seq).reduce(reduce, from);
}

/* ───────────── Selectors ───────────── */

export const raisedQuestions = (s: LiveState) =>
  s.questionOrder.map((id) => s.questions[id]).filter((q) => q.status === "raised");

/** A student's open question: raised, called on, parked, or answered but not yet judged. */
export function openQuestionFor(s: LiveState, studentId: string): LiveQuestion | undefined {
  return Object.values(s.questions).find(
    (q) =>
      q.studentId === studentId &&
      (q.status === "raised" || q.status === "called_on" || q.status === "deferred" || q.status === "answered"),
  );
}

/** Parked questions whose hand should go back up now (at a natural break, after a short wait). */
export function reraisableQuestions(s: LiveState, now: number, minMs = TUNING.DEFER_MIN_MS): LiveQuestion[] {
  if (s.ended || !isNaturalBreak(s)) return [];
  return s.questionOrder
    .map((id) => s.questions[id])
    .filter((q) => q.status === "deferred" && now - (q.deferredAt ?? 0) >= minMs)
    .slice(0, 1);
}

/** New (non-follow-up) questions each student has raised so far. */
export function askedCountByStudent(s: LiveState): Map<string, number> {
  const m = new Map<string, number>();
  for (const q of Object.values(s.questions)) if (!q.parentQuestionId) m.set(q.studentId, (m.get(q.studentId) ?? 0) + 1);
  return m;
}

/** Hands raised longer than the expiry, at time `now`. */
export function expiredHands(s: LiveState, now: number, expiryMs = TUNING.HAND_EXPIRY_MS): LiveQuestion[] {
  return raisedQuestions(s).filter((q) => now - q.raisedAt >= expiryMs);
}

export const timerIsDue = (s: LiveState, now: number) => !s.timerZero && s.timerEndsAt > 0 && now >= s.timerEndsAt;

/** Teacher utterances not yet covered by a review. */
export const unreviewedUtterances = (s: LiveState) =>
  s.transcript.filter((t) => t.speaker === "teacher" && t.seq > s.reviewedUpToSeq);

/**
 * Natural break for follow-ups and parked questions (open question #4, interim):
 * no hand is up and nobody is being answered.
 */
export function isNaturalBreak(s: LiveState): boolean {
  if (s.calledOn) return false;
  return !Object.values(s.questions).some((q) => q.status === "raised" || q.status === "called_on" || q.status === "answered");
}

/**
 * Follow-ups that may be asked in a review of utterances starting at `firstSeq`:
 * only those queued before the Teacher said those things, so a follow-up never
 * comes back in the same breath as the answer that caused it.
 */
export function eligibleFollowUps(s: LiveState, firstSeq: number): PendingFollowUp[] {
  return s.pendingFollowUps.filter((f) => f.queuedSeq < firstSeq);
}

/** Server-side guard: is this action allowed right now? Returns an error message or null. */
export function validateAction(s: LiveState, action: LiveAction): string | null {
  if (s.ended) return "This session has ended.";
  switch (action.type) {
    case "teach":
      if (!action.text.trim()) return "Say something first.";
      if (s.calledOn) return "Answer the student you called on first.";
      return null;
    case "answer": {
      if (!action.text.trim()) return "Say something first.";
      const q = s.questions[action.questionId];
      if (!q || q.status !== "called_on") return "That question isn't waiting for an answer.";
      return null;
    }
    case "call_on": {
      if (s.calledOn) return "You're already answering a question.";
      const q = s.questions[action.questionId];
      if (!q || q.status !== "raised") return "That hand isn't raised any more.";
      return null;
    }
    case "expire": {
      const q = s.questions[action.questionId];
      if (!q || q.status !== "raised") return "Nothing to lower.";
      return null;
    }
    case "defer": {
      const q = s.questions[action.questionId];
      if (!q || q.status !== "called_on") return "That question isn't waiting for an answer.";
      return null;
    }
    case "concept":
      if (s.mode !== "guided") return "Concepts only advance in Guided mode.";
      if (action.index < 0 || action.index >= s.conceptIds.length) return "No such concept.";
      return null;
    case "tick":
    case "end":
      return null;
  }
}
