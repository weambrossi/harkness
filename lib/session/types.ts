/**
 * Live session events (docs/TASKS.md "Saved events"). Events are the source of
 * truth: the server appends them, the client and server both rebuild state
 * from them with the same reducer (lib/session/machine.ts).
 */
export const TRIGGERS = ["wrong", "unclear", "skipped", "pause", "follow_up"] as const;
export type Trigger = (typeof TRIGGERS)[number];

export type SessionMode = "guided" | "open";
export type InputMode = "text" | "voice";
/** How readily students raise hands, chosen at session setup (SPEC §3). */
export const CLASS_ENERGIES = ["focused", "engaged", "buzzing"] as const;
export type ClassEnergy = (typeof CLASS_ENERGIES)[number];

export type EventPayloads = {
  session_started: { mode: SessionMode; timerMinutes: number; conceptIds: string[]; studentIds: string[]; timerEndsAt: number; energy?: ClassEnergy };
  concept_changed: { index: number; conceptId: string };
  teacher_utterance: { text: string; input: InputMode; role: "teaching" | "answer"; questionId?: string };
  review_completed: {
    reviewId: string;
    coversUpToSeq: number;
    latencyMs: number;
    model: string;
    naturalBreak: boolean;
    /** Guided mode: the model thinks the current concept is done (prompts "move on?"). */
    topicEnded?: boolean;
    issues: { kind: "wrong" | "unclear" | "skipped"; teacherStatement: string; chunkId?: string }[];
    candidates: ReviewCandidate[];
    raisedQuestionIds: string[];
    error?: string;
  };
  hand_raised: {
    questionId: string;
    studentId: string;
    trigger: Trigger;
    isHint: boolean;
    text: string;
    conceptId?: string;
    parentQuestionId?: string;
  };
  hand_lowered: { questionId: string; reason: "expired" };
  called_on: { questionId: string; via: "click" | "voice" };
  /** Teacher parked a called-on question ("let's come back to that"). */
  question_deferred: { questionId: string };
  /** A parked question's hand goes back up at the next natural break. */
  hand_reraised: { questionId: string };
  student_spoke: { questionId: string; text: string };
  answer_judged: {
    questionId: string;
    resolved: boolean;
    confidence: number;
    stillConfusedAbout?: string;
    contradictsMaterial: boolean;
    latencyMs: number;
    error?: string;
  };
  follow_up_queued: { questionId: string; studentId: string; stillConfusedAbout: string };
  timer_zero: Record<string, never>;
  session_ended: Record<string, never>;
};

export type EventType = keyof EventPayloads;

export type SessionEvent = {
  [K in EventType]: { id: string; seq: number; at: number; type: K; payload: EventPayloads[K] };
}[EventType];

export type NewEvent = {
  [K in EventType]: { type: K; payload: EventPayloads[K]; at?: number };
}[EventType];

export type ReviewCandidate = {
  studentId: string;
  urge: number;
  trigger: Trigger;
  question: string;
  isHint: boolean;
  conceptId?: string;
  followUpOf?: string;
};

export type QuestionStatus = "raised" | "expired" | "called_on" | "deferred" | "answered" | "resolved" | "unresolved";

export type LiveQuestion = {
  id: string;
  studentId: string;
  text: string;
  trigger: Trigger;
  isHint: boolean;
  conceptId?: string;
  parentQuestionId?: string;
  status: QuestionStatus;
  raisedAt: number;
  calledOnAt?: number;
  deferredAt?: number;
  loweredAt?: number;
  answer?: string;
  answeredAt?: number;
  resolved?: boolean;
  stillConfusedAbout?: string;
};

export type TranscriptEntry = {
  eventId: string;
  seq: number;
  at: number;
  speaker: "teacher" | { studentId: string };
  text: string;
  role: "teaching" | "answer" | "question";
  questionId?: string;
};

export type PendingFollowUp = { parentQuestionId: string; studentId: string; stillConfusedAbout: string; queuedAt: number; queuedSeq: number };

/** Client actions sent to POST /api/sessions/[id]/act. */
export type LiveAction =
  | { type: "teach"; text: string; input: InputMode }
  | { type: "answer"; questionId: string; text: string; input: InputMode }
  | { type: "call_on"; questionId: string; via: "click" | "voice" }
  | { type: "expire"; questionId: string }
  | { type: "defer"; questionId: string }
  | { type: "concept"; index: number }
  | { type: "tick" }
  | { type: "end" };
