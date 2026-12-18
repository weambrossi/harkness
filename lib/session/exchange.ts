/** The question the Teacher is answering, and how the student took the answer. Pure. */
import type { LiveState } from "./machine";
import { TUNING } from "./tuning";
import type { LiveQuestion, SessionEvent } from "./types";

export type Exchange = {
  question: LiveQuestion;
  /** asking: waiting for the Teacher. judging: the student is taking in the answer. The rest: how it landed. */
  phase: "asking" | "judging" | "resolved" | "confused" | "heard";
  stillConfusedAbout?: string;
};

/** The open exchange, or one that finished moments ago so the Teacher can see how it went. */
export function currentExchange(state: LiveState, events: SessionEvent[], now: number): Exchange | null {
  if (state.calledOn) return { question: state.questions[state.calledOn], phase: "asking" };

  const question = Object.values(state.questions)
    .filter((q) => q.answeredAt != null)
    .sort((a, b) => b.answeredAt! - a.answeredAt!)[0];
  if (!question) return null;
  if (question.status === "answered") return { question, phase: "judging" };

  const judged = events.findLast((e) => e.type === "answer_judged" && e.payload.questionId === question.id);
  if (judged?.type !== "answer_judged" || now - judged.at > TUNING.OUTCOME_MS) return null;
  // The check itself failed, so don't claim the student understood.
  if (judged.payload.error) return { question, phase: "heard" };
  return judged.payload.resolved
    ? { question, phase: "resolved" }
    : { question, phase: "confused", stillConfusedAbout: judged.payload.stillConfusedAbout };
}
