import { describe, expect, it } from "vitest";
import { chooseHands, seededRng, type PolicyContext } from "./handRaisePolicy";
import type { ReviewCandidate } from "./types";

const base = (over: Partial<PolicyContext> = {}): PolicyContext => ({
  timerZero: false,
  studentIds: ["ana", "ben", "cleo", "dev"],
  busyStudentIds: new Set(),
  followUpStudentIds: new Set(),
  pendingFollowUpStudentIds: new Set(),
  raisedCount: 0,
  rng: seededRng(1),
  ...over,
});

const cand = (studentId: string, trigger: ReviewCandidate["trigger"], urge: number): ReviewCandidate => ({
  studentId,
  trigger,
  urge,
  question: "Hmm?",
  isHint: trigger === "wrong",
});

function rate(c: ReviewCandidate, runs = 1000) {
  const rng = seededRng(42);
  let raised = 0;
  for (let i = 0; i < runs; i++) if (chooseHands([c], base({ rng })).length) raised++;
  return raised / runs;
}

describe("chooseHands", () => {
  it("a wrong statement with high urge raises a hand almost always", () => {
    expect(rate(cand("ana", "wrong", 0.95))).toBeGreaterThanOrEqual(0.85);
  });

  it("a plain pause with low urge rarely raises one", () => {
    expect(rate(cand("ana", "pause", 0.2))).toBeLessThan(0.1);
  });

  it("below the minimum urge never raises", () => {
    expect(rate(cand("ana", "wrong", 0.05))).toBe(0);
  });

  it("never raises at timer zero", () => {
    expect(chooseHands([cand("ana", "wrong", 1)], base({ timerZero: true }))).toEqual([]);
  });

  it("skips students who already have an open question, and unknown students", () => {
    const out = chooseHands([cand("ana", "wrong", 1), cand("zed", "wrong", 1)], base({ busyStudentIds: new Set(["ana"]), rng: () => 0 }));
    expect(out).toEqual([]);
  });

  it("respects the per-review and total caps", () => {
    const all = ["ana", "ben", "cleo", "dev"].map((s) => cand(s, "wrong", 1));
    expect(chooseHands(all, base({ rng: () => 0 }))).toHaveLength(2);
    expect(chooseHands(all, base({ rng: () => 0, raisedCount: 2 }))).toHaveLength(1);
    expect(chooseHands(all, base({ rng: () => 0, raisedCount: 3 }))).toHaveLength(0);
  });

  it("prefers higher-probability candidates when capped", () => {
    const out = chooseHands(
      [cand("ana", "pause", 0.5), cand("ben", "wrong", 0.9), cand("cleo", "unclear", 0.8)],
      base({ rng: () => 0 }),
    );
    expect(out.map((c) => c.studentId)).toEqual(["ben", "cleo"]);
  });

  it("follow-ups at a natural break skip the draw and come first", () => {
    const out = chooseHands(
      [cand("ben", "wrong", 1), { ...cand("ana", "follow_up", 0.1), followUpOf: "q1" }],
      base({ followUpStudentIds: new Set(["ana"]), pendingFollowUpStudentIds: new Set(["ana"]), rng: () => 0.99 }),
    );
    expect(out.map((c) => c.studentId)).toEqual(["ana"]);
  });

  it("a follow-up outside a natural break is not raised, and that student doesn't ask something else", () => {
    const out = chooseHands(
      [{ ...cand("ana", "follow_up", 1), followUpOf: "q1" }, cand("ana", "wrong", 1)],
      base({ pendingFollowUpStudentIds: new Set(["ana"]), rng: () => 0 }),
    );
    expect(out).toEqual([]);
  });

  it("drops empty questions and duplicate students", () => {
    const out = chooseHands([{ ...cand("ana", "wrong", 1), question: "  " }, cand("ben", "wrong", 1), cand("ben", "unclear", 1)], base({ rng: () => 0 }));
    expect(out.map((c) => [c.studentId, c.trigger])).toEqual([["ben", "wrong"]]);
  });
});
