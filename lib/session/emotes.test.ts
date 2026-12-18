import { expect, test } from "vitest";
import { currentExchange } from "./exchange";
import { emoteFor } from "./emotes";
import { replay } from "./machine";
import { TUNING } from "./tuning";
import type { NewEvent, SessionEvent } from "./types";

const start: NewEvent = { type: "session_started", payload: { mode: "open", timerMinutes: 5, conceptIds: [], studentIds: ["ana", "dev", "cleo"], timerEndsAt: 1e9 } };
const raised: NewEvent = { type: "hand_raised", payload: { questionId: "q", studentId: "dev", trigger: "unclear", isHint: false, text: "Why?" } };
const called: NewEvent = { type: "called_on", payload: { questionId: "q", via: "click" } };
const answer: NewEvent = { type: "teacher_utterance", payload: { text: "Because.", input: "voice", role: "answer", questionId: "q" } };
const judged = (resolved: boolean, error?: string): NewEvent => ({
  type: "answer_judged",
  payload: { questionId: "q", resolved, confidence: 1, stillConfusedAbout: resolved ? undefined : "the point", contradictsMaterial: false, latencyMs: 1, error },
});

/** One event per second; `after` is how long ago the last one happened. */
function at(list: NewEvent[], after = 0) {
  const events = list.map((e, i) => ({ ...e, id: `e${i}`, seq: i + 1, at: i * 1000 })) as SessionEvent[];
  return { events, state: replay(events), now: (list.length - 1) * 1000 + after, reviewing: false, teacherBusy: false };
}
const dev = (i: ReturnType<typeof at>) => emoteFor("dev", i)?.name ?? null;

test("a student's emote follows their question from hand to answer", () => {
  expect(dev(at([start, raised]))).toBe("alert");
  expect(dev(at([start, raised, called]))).toBe("question");
  expect(dev(at([start, raised, called, answer]))).toBe("dots");
  expect(dev(at([start, raised, called, answer, judged(true)]))).toBe("heart");
  expect(dev(at([start, raised, called, answer, judged(false)]))).toBe("scribble");
  expect(dev(at([start, raised, called, answer, judged(true)], TUNING.REACTION_MS))).toBeNull();
});

test("nobody nods off while the Teacher is talking", () => {
  const quiet = at([start], TUNING.SLEEPY_AFTER_MS + 1);
  expect(dev(quiet)).toBe("sleepy");
  expect(dev({ ...quiet, teacherBusy: true })).toBeNull();
});

test("an exchange shows how the answer landed, then goes away", () => {
  const phase = (list: NewEvent[], after = 0) => {
    const i = at(list, after);
    return currentExchange(i.state, i.events, i.now)?.phase ?? null;
  };
  expect(phase([start, raised])).toBeNull();
  expect(phase([start, raised, called])).toBe("asking");
  expect(phase([start, raised, called, answer])).toBe("judging");
  expect(phase([start, raised, called, answer, judged(false)])).toBe("confused");
  expect(phase([start, raised, called, answer, judged(false)], TUNING.OUTCOME_MS + 1)).toBeNull();
  // A failed check must not read as the student understanding.
  expect(phase([start, raised, called, answer, judged(true, "timeout")])).toBe("heard");
});
