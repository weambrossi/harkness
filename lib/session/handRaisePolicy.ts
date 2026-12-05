/**
 * Turns the class review's proposals (A4) into actual raised hands
 * (SPEC §4: hands go up at random moments, more often when the Teacher said
 * something wrong, unclear, skipped something, or paused).
 *
 * Pure; randomness is injected so tests are deterministic.
 */
import { TUNING } from "./tuning";
import type { ReviewCandidate } from "./types";

export type PolicyContext = {
  timerZero: boolean;
  /** Students allowed to speak (seated in this session). */
  studentIds: string[];
  /** Students who already have an open question. */
  busyStudentIds: Set<string>;
  /** Students with a pending follow-up, when it's a natural break. */
  followUpStudentIds: Set<string>;
  /** Students with a pending follow-up at all (they only speak via their follow-up). */
  pendingFollowUpStudentIds: Set<string>;
  raisedCount: number;
  rng: () => number;
  tuning?: Pick<typeof TUNING, "MAX_HANDS_UP" | "MAX_NEW_HANDS_PER_REVIEW" | "TRIGGER_WEIGHT" | "MIN_URGE">;
};

export type ChosenHand = ReviewCandidate & { probability: number };

export function chooseHands(candidates: ReviewCandidate[], ctx: PolicyContext): ChosenHand[] {
  const t = ctx.tuning ?? TUNING;
  if (ctx.timerZero) return [];

  const seated = new Set(ctx.studentIds);
  const seen = new Set<string>();
  const valid = candidates.filter((c) => {
    if (!seated.has(c.studentId) || ctx.busyStudentIds.has(c.studentId) || seen.has(c.studentId)) return false;
    if (!c.question.trim()) return false;
    seen.add(c.studentId);
    return true;
  });

  const room = Math.max(0, Math.min(t.MAX_NEW_HANDS_PER_REVIEW, t.MAX_HANDS_UP - ctx.raisedCount));
  if (room === 0) return [];

  const chosen: ChosenHand[] = [];

  // Follow-ups at a natural break go first and skip the random draw (at most one).
  const followUp = valid.find((c) => c.trigger === "follow_up" && ctx.followUpStudentIds.has(c.studentId));
  if (followUp) chosen.push({ ...followUp, probability: 1 });

  const others = valid
    .filter((c) => c.trigger !== "follow_up" && !ctx.pendingFollowUpStudentIds.has(c.studentId))
    .map((c) => {
      const urge = Math.max(0, Math.min(1, c.urge));
      const probability = urge < t.MIN_URGE ? 0 : urge * t.TRIGGER_WEIGHT[c.trigger];
      return { ...c, probability };
    })
    .filter((c) => c.probability > 0 && ctx.rng() < c.probability)
    .sort((a, b) => b.probability - a.probability);

  for (const c of others) {
    if (chosen.length >= room) break;
    chosen.push(c);
  }
  return chosen.slice(0, room);
}

/** Small seeded PRNG (mulberry32) for tests and reproducible runs. */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
