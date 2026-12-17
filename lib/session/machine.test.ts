import { describe, expect, it } from "vitest";
import {
  expiredHands,
  isNaturalBreak,
  openQuestionFor,
  raisedQuestions,
  reduce,
  replay,
  reraisableQuestions,
  askedCountByStudent,
  timerIsDue,
  unreviewedUtterances,
  validateAction,
} from "./machine";
import type { EventPayloads, EventType, SessionEvent } from "./types";

let seq = 0;
const T0 = 1_000_000;
function ev<K extends EventType>(type: K, payload: EventPayloads[K], at = T0): SessionEvent {
  seq += 1;
  return { id: `e${seq}`, seq, at, type, payload } as SessionEvent;
}

function started() {
  seq = 0;
  return replay([
    ev("session_started", {
      mode: "guided",
      timerMinutes: 5,
      conceptIds: ["k1", "k2"],
      studentIds: ["ana", "ben"],
      timerEndsAt: T0 + 5 * 60_000,
    }),
  ]);
}

const raise = (questionId: string, studentId: string, at = T0, extra: Partial<EventPayloads["hand_raised"]> = {}) =>
  ev("hand_raised", { questionId, studentId, trigger: "unclear", isHint: false, text: "Why?", ...extra }, at);

describe("hand expiry (45 s)", () => {
  it("is not expired at 44.9 s, expired at exactly 45 s", () => {
    const s = reduce(started(), raise("q1", "ana", T0));
    expect(expiredHands(s, T0 + 44_900)).toHaveLength(0);
    expect(expiredHands(s, T0 + 45_000).map((q) => q.id)).toEqual(["q1"]);
  });

  it("lowering a hand marks it expired; lowering twice is a no-op", () => {
    let s = reduce(started(), raise("q1", "ana"));
    s = reduce(s, ev("hand_lowered", { questionId: "q1", reason: "expired" }, T0 + 45_000));
    expect(s.questions.q1.status).toBe("expired");
    const again = reduce(s, ev("hand_lowered", { questionId: "q1", reason: "expired" }, T0 + 46_000));
    expect(again.questions.q1.loweredAt).toBe(T0 + 45_000);
  });
});

describe("calling on and answering", () => {
  it("only raised hands can be called on", () => {
    const s = started();
    expect(validateAction(s, { type: "call_on", questionId: "nope", via: "click" })).toMatch(/isn't raised/);
  });

  it("after call-on the next message is the answer, and teaching is blocked until then", () => {
    let s = reduce(started(), raise("q1", "ana"));
    expect(validateAction(s, { type: "call_on", questionId: "q1", via: "click" })).toBeNull();
    s = reduce(s, ev("called_on", { questionId: "q1", via: "click" }));
    expect(s.calledOn).toBe("q1");
    expect(validateAction(s, { type: "teach", text: "hi", input: "text" })).toMatch(/Answer/);
    expect(validateAction(s, { type: "answer", questionId: "q1", text: "Because…", input: "text" })).toBeNull();

    s = reduce(s, ev("teacher_utterance", { text: "Because…", input: "text", role: "answer", questionId: "q1" }));
    expect(s.calledOn).toBeNull();
    expect(s.questions.q1.status).toBe("answered");
    expect(s.questions.q1.answer).toBe("Because…");
  });

  it("can't call on a second student while one is being answered", () => {
    let s = reduce(reduce(started(), raise("q1", "ana")), raise("q2", "ben"));
    s = reduce(s, ev("called_on", { questionId: "q1", via: "click" }));
    expect(validateAction(s, { type: "call_on", questionId: "q2", via: "click" })).toMatch(/already/);
  });
});

describe("judging and follow-ups", () => {
  function answered() {
    let s = reduce(started(), raise("q1", "ana"));
    s = reduce(s, ev("called_on", { questionId: "q1", via: "click" }));
    return reduce(s, ev("teacher_utterance", { text: "meh", input: "text", role: "answer", questionId: "q1" }));
  }

  it("resolved answer closes the question", () => {
    const s = reduce(answered(), ev("answer_judged", { questionId: "q1", resolved: true, confidence: 0.9, contradictsMaterial: false, latencyMs: 1 }));
    expect(s.questions.q1.status).toBe("resolved");
    expect(openQuestionFor(s, "ana")).toBeUndefined();
  });

  it("unresolved answer queues exactly one follow-up per student", () => {
    let s = reduce(answered(), ev("answer_judged", { questionId: "q1", resolved: false, confidence: 0.8, stillConfusedAbout: "why", contradictsMaterial: false, latencyMs: 1 }));
    s = reduce(s, ev("follow_up_queued", { questionId: "q1", studentId: "ana", stillConfusedAbout: "why" }));
    s = reduce(s, ev("follow_up_queued", { questionId: "q1", studentId: "ana", stillConfusedAbout: "why" }));
    expect(s.pendingFollowUps).toHaveLength(1);

    // Raising the follow-up clears it from the queue.
    s = reduce(s, raise("q2", "ana", T0, { trigger: "follow_up", parentQuestionId: "q1" }));
    expect(s.pendingFollowUps).toHaveLength(0);
    expect(s.questions.q2.parentQuestionId).toBe("q1");
  });

  it("timer zero keeps pending follow-ups (SPEC §4)", () => {
    let s = reduce(answered(), ev("follow_up_queued", { questionId: "q1", studentId: "ana", stillConfusedAbout: "why" }));
    s = reduce(s, ev("timer_zero", {}));
    expect(s.timerZero).toBe(true);
    expect(s.pendingFollowUps).toHaveLength(1);
  });
});

describe("natural break", () => {
  it("is false while a hand is up or an answer is pending, true otherwise", () => {
    let s = started();
    expect(isNaturalBreak(s)).toBe(true);
    s = reduce(s, raise("q1", "ana"));
    expect(isNaturalBreak(s)).toBe(false);
    s = reduce(s, ev("hand_lowered", { questionId: "q1", reason: "expired" }));
    expect(isNaturalBreak(s)).toBe(true);
  });
});

describe("timer", () => {
  it("is due once the end time passes, and stays done after timer_zero", () => {
    let s = started();
    expect(timerIsDue(s, T0 + 5 * 60_000 - 1)).toBe(false);
    expect(timerIsDue(s, T0 + 5 * 60_000)).toBe(true);
    s = reduce(s, ev("timer_zero", {}));
    expect(timerIsDue(s, T0 + 10 * 60_000)).toBe(false);
  });

  it("existing hands stay callable after timer zero", () => {
    let s = reduce(started(), raise("q1", "ana"));
    s = reduce(s, ev("timer_zero", {}));
    expect(validateAction(s, { type: "call_on", questionId: "q1", via: "click" })).toBeNull();
  });
});

describe("reviews", () => {
  it("tracks which utterances are unreviewed", () => {
    let s = started();
    s = reduce(s, ev("teacher_utterance", { text: "one", input: "text", role: "teaching" }));
    s = reduce(s, ev("teacher_utterance", { text: "two", input: "text", role: "teaching" }));
    expect(unreviewedUtterances(s).map((u) => u.text)).toEqual(["one", "two"]);
    const covered = s.lastSeq;
    s = reduce(s, ev("review_completed", { reviewId: "r", coversUpToSeq: covered, latencyMs: 1, model: "m", naturalBreak: true, issues: [], candidates: [], raisedQuestionIds: [] }));
    expect(unreviewedUtterances(s)).toHaveLength(0);
  });
});

describe("ending", () => {
  it("lowers raised hands and blocks further actions", () => {
    let s = reduce(started(), raise("q1", "ana"));
    s = reduce(s, ev("session_ended", {}));
    expect(raisedQuestions(s)).toHaveLength(0);
    expect(validateAction(s, { type: "teach", text: "x", input: "text" })).toMatch(/ended/);
  });
});

describe("replay", () => {
  it("is deterministic and idempotent regardless of input order", () => {
    seq = 0;
    const events = [
      ev("session_started", { mode: "open", timerMinutes: 10, conceptIds: [], studentIds: ["ana"], timerEndsAt: T0 + 600_000 }),
      ev("teacher_utterance", { text: "hello", input: "text", role: "teaching" }),
      raise("q1", "ana"),
      ev("called_on", { questionId: "q1", via: "click" }),
    ];
    const a = replay(events);
    const b = replay([...events].reverse());
    expect(b).toEqual(a);
    expect(replay(events, a)).toEqual(a);
  });
});

describe("follow-up timing", () => {
  it("a follow-up isn't eligible for the review of the answer that caused it", async () => {
    const { eligibleFollowUps } = await import("./machine");
    let s = reduce(started(), raise("q1", "ana"));
    s = reduce(s, ev("called_on", { questionId: "q1", via: "click" }));
    s = reduce(s, ev("teacher_utterance", { text: "meh", input: "text", role: "answer", questionId: "q1" }));
    const answerSeq = s.lastSeq;
    s = reduce(s, ev("follow_up_queued", { questionId: "q1", studentId: "ana", stillConfusedAbout: "why" }));
    expect(eligibleFollowUps(s, answerSeq)).toHaveLength(0);
    s = reduce(s, ev("teacher_utterance", { text: "next", input: "text", role: "teaching" }));
    expect(eligibleFollowUps(s, s.lastSeq)).toHaveLength(1);
  });
});

describe("parking a question", () => {
  const calledOn = () => {
    let s = reduce(started(), raise("q1", "ana", T0));
    s = reduce(s, ev("called_on", { questionId: "q1", via: "click" }, T0 + 1000));
    return s;
  };

  it("only a called-on question can be parked", () => {
    expect(validateAction(reduce(started(), raise("q1", "ana")), { type: "defer", questionId: "q1" })).not.toBeNull();
    expect(validateAction(calledOn(), { type: "defer", questionId: "q1" })).toBeNull();
  });

  it("frees the Teacher, keeps the student busy, and re-raises at a later natural break", () => {
    let s = reduce(calledOn(), ev("question_deferred", { questionId: "q1" }, T0 + 2000));
    expect(s.calledOn).toBeNull();
    expect(s.questions.q1.status).toBe("deferred");
    expect(openQuestionFor(s, "ana")?.id).toBe("q1");
    expect(validateAction(s, { type: "teach", text: "Moving on", input: "text" })).toBeNull();

    expect(reraisableQuestions(s, T0 + 2000 + 19_999)).toHaveLength(0);
    expect(reraisableQuestions(s, T0 + 2000 + 20_000).map((q) => q.id)).toEqual(["q1"]);

    // Not while another hand is up.
    const busy = reduce(s, raise("q2", "ben", T0 + 3000));
    expect(reraisableQuestions(busy, T0 + 60_000)).toHaveLength(0);

    s = reduce(s, ev("hand_reraised", { questionId: "q1" }, T0 + 30_000));
    expect(s.questions.q1.status).toBe("raised");
    expect(s.questions.q1.raisedAt).toBe(T0 + 30_000);
    expect(validateAction(s, { type: "call_on", questionId: "q1", via: "click" })).toBeNull();
  });
});

describe("move-on suggestion (Guided)", () => {
  const review = (topicEnded: boolean) =>
    ev("review_completed", { reviewId: "r", coversUpToSeq: 1, latencyMs: 1, model: "m", naturalBreak: true, topicEnded, issues: [], candidates: [], raisedQuestionIds: [] });

  it("is set when the review says the topic ended, and cleared by changing concept", () => {
    let s = reduce(started(), review(false));
    expect(s.suggestNextSeq).toBeNull();
    s = reduce(s, review(true));
    expect(s.suggestNextSeq).toBe(s.lastSeq);
    s = reduce(s, ev("concept_changed", { index: 1, conceptId: "k2" }));
    expect(s.suggestNextSeq).toBeNull();
    // Last concept: nothing to move on to.
    s = reduce(s, review(true));
    expect(s.suggestNextSeq).toBeNull();
  });
});

describe("class energy", () => {
  it("defaults to engaged and counts new questions per student", () => {
    let s = started();
    expect(s.energy).toBe("engaged");
    s = reduce(s, raise("q1", "ana"));
    s = reduce(s, raise("q2", "ana", T0, { parentQuestionId: "q1", trigger: "follow_up" }));
    expect(askedCountByStudent(s).get("ana")).toBe(1);
  });
});
