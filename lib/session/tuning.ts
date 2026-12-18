/**
 * Live-session knobs. HAND_EXPIRY_MS comes from the spec; hand-raise limits
 * come from the class energy chosen at setup (SPEC §3); the rest are tuned by
 * playing real sessions.
 */
import type { ClassEnergy, Trigger } from "./types";

export const TUNING = {
  /** SPEC §4: an ignored hand goes down after 45 s. */
  HAND_EXPIRY_MS: 45_000,
  /** Max hands up at the same time at the default energy; see ENERGY below. */
  MAX_HANDS_UP: 3,
  /** Max new hands from a single review at the default energy; see ENERGY below. */
  MAX_NEW_HANDS_PER_REVIEW: 2,
  /** How strongly each trigger turns a student's urge into a raised hand. */
  TRIGGER_WEIGHT: {
    wrong: 0.95,
    unclear: 0.75,
    skipped: 0.6,
    pause: 0.3,
    follow_up: 1,
  } satisfies Record<Trigger, number>,
  /** Below this urge a student never raises a hand. */
  MIN_URGE: 0.15,
  /** A parked question's hand goes back up no sooner than this, at a natural break. */
  DEFER_MIN_MS: 20_000,
  /** A live session untouched this long is ended and scored when next seen. */
  ABANDON_AFTER_MS: 24 * 60 * 60_000,
  /** Live model timeouts (TASKS "Latency and cost notes"). */
  REVIEW_TIMEOUT_MS: 6_000,
  JUDGE_TIMEOUT_MS: 5_000,
  /** How long a student stays Happy after a resolved answer. */
  HAPPY_MS: 2_000,
  /** How long a momentary emote (got it, a bit lost) stays up. */
  REACTION_MS: 5_000,
  /** How long the Teacher sees how an answer landed. */
  OUTCOME_MS: 10_000,
  /** With nobody talking for this long, students start nodding off. */
  SLEEPY_AFTER_MS: 60_000,
  /** A spoken answer is sent once the Teacher has been quiet this much longer than a pause. */
  ANSWER_HOLD_MS: 1_500,
  /** Teacher speech: how often live captions refresh while talking. */
  CAPTION_MS: 1_200,
  /** Teacher speech: silence that ends an utterance (open question #6; M6). */
  PAUSE_MS: 1_200,
  /** Teacher speech: flush a long monologue at this length even without a pause. */
  MAX_SEGMENT_MS: 25_000,
  /** Rolling transcript window sent to the live model (characters). */
  TRANSCRIPT_WINDOW_CHARS: 6_000,
  /** Material excerpt budget for live calls (characters, ~3k tokens). */
  EXCERPT_BUDGET_CHARS: 12_000,
} as const;

/** Suggested number of concepts for a timer (open question #7: interim ~1 per 3 minutes). */
export function suggestConceptCount(timerMinutes: number, available: number): number {
  const n = Math.max(1, Math.round(timerMinutes / 3));
  return Math.min(n, Math.max(available, 0)) || Math.min(1, available);
}

export type EnergyTuning = {
  label: string;
  blurb: string;
  MAX_HANDS_UP: number;
  MAX_NEW_HANDS_PER_REVIEW: number;
  /** Trigger weight for a plain pause (others are shared). */
  PAUSE_WEIGHT: number;
  /** New (non-follow-up) questions a student may ask per session; null = no cap. */
  MAX_QUESTIONS_PER_STUDENT: number | null;
};

/** Class energy levels (SPEC §3). "Engaged" is the default and matches the original tuning. */
export const ENERGY: Record<ClassEnergy, EnergyTuning> = {
  focused: {
    label: "Focused",
    blurb: "A calm room. One hand at a time, mostly when something is off.",
    MAX_HANDS_UP: 2,
    MAX_NEW_HANDS_PER_REVIEW: 1,
    PAUSE_WEIGHT: 0.15,
    MAX_QUESTIONS_PER_STUDENT: 4,
  },
  engaged: {
    label: "Engaged",
    blurb: "A healthy back-and-forth. Students speak up when it helps.",
    MAX_HANDS_UP: 3,
    MAX_NEW_HANDS_PER_REVIEW: 2,
    PAUSE_WEIGHT: 0.3,
    MAX_QUESTIONS_PER_STUDENT: null,
  },
  buzzing: {
    label: "Buzzing",
    blurb: "An eager class. Hands go up often, even at quiet pauses.",
    MAX_HANDS_UP: 4,
    MAX_NEW_HANDS_PER_REVIEW: 2,
    PAUSE_WEIGHT: 0.5,
    MAX_QUESTIONS_PER_STUDENT: null,
  },
};

export const DEFAULT_ENERGY: ClassEnergy = "engaged";

/** Hand-raise knobs for chooseHands at a given energy. */
export function handTuning(energy: ClassEnergy = DEFAULT_ENERGY) {
  const e = ENERGY[energy];
  return {
    MAX_HANDS_UP: e.MAX_HANDS_UP,
    MAX_NEW_HANDS_PER_REVIEW: e.MAX_NEW_HANDS_PER_REVIEW,
    TRIGGER_WEIGHT: { ...TUNING.TRIGGER_WEIGHT, pause: e.PAUSE_WEIGHT },
    MIN_URGE: TUNING.MIN_URGE,
    MAX_QUESTIONS_PER_STUDENT: e.MAX_QUESTIONS_PER_STUDENT,
  };
}
