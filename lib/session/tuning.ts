/**
 * Live-session knobs. HAND_EXPIRY_MS comes from the spec; the rest are interim
 * values pending open questions #2–#6, tuned by playing real sessions.
 */
import type { Trigger } from "./types";

export const TUNING = {
  /** SPEC §4: an ignored hand goes down after 45 s. */
  HAND_EXPIRY_MS: 45_000,
  /** Max hands up at the same time (open question #2). */
  MAX_HANDS_UP: 3,
  /** Max new hands from a single review (open question #2). */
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
  /** Live model timeouts (TASKS "Latency and cost notes"). */
  REVIEW_TIMEOUT_MS: 6_000,
  JUDGE_TIMEOUT_MS: 5_000,
  /** How long a student stays Happy after a resolved answer. */
  HAPPY_MS: 2_000,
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
