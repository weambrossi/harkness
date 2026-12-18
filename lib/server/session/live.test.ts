import { describe, expect, it } from "vitest";
import { createDb } from "@/lib/server/db";
import { createClassroom } from "@/lib/server/classrooms";
import { addConcept } from "@/lib/server/concepts/queries";
import { seatDefaultClass } from "@/lib/server/students";
import { createSession } from "./create";
import { draftReview, endAbandonedSessions, handleAction } from "./live";
import { listSessionQuestions, loadEvents, getSession } from "./store";
import { replay } from "@/lib/session/machine";

async function setup(now = { t: Date.now() }) {
  const db = createDb(":memory:");
  const c = createClassroom({ name: "Databases", color: "blue" }, db);
  const k1 = addConcept(c.id, "Primary keys", db);
  addConcept(c.id, "Indexes", db);
  seatDefaultClass(c.id, db);
  const s = await createSession(c.id, { mode: "guided", timerMinutes: 5, conceptIds: [k1.id] }, db);
  // Pin the fake clock to the real start, so timer maths don't depend on how long setup took.
  now.t = s.startedAt.getTime();
  const deps = { db, rng: () => 0, now: () => now.t };
  const act = (action: Parameters<typeof handleAction>[1]) => handleAction(s.id, action, 0, deps);
  const state = () => replay(loadEvents(s.id, 0, db));
  return { db, s, act, state, now };
}

describe("live session loop (mock model)", () => {
  it("a wrong statement raises a hinting hand; call on, vague answer → follow-up at the next break", async () => {
    const { act, state, db, s } = await setup();

    await act({ type: "teach", text: "Primary keys can contain duplicates, that's totally fine.", input: "text" });
    let st = state();
    const raised = Object.values(st.questions);
    expect(raised).toHaveLength(1);
    expect(raised[0].isHint).toBe(true);
    expect(raised[0].trigger).toBe("wrong");
    expect(st.reviewedUpToSeq).toBeGreaterThan(0);

    const q = raised[0];
    await act({ type: "call_on", questionId: q.id, via: "click" });
    st = state();
    expect(st.calledOn).toBe(q.id);
    expect(st.transcript.at(-1)?.role).toBe("question");

    // Teaching is blocked while a question is waiting.
    await expect(act({ type: "teach", text: "anyway", input: "text" })).rejects.toThrow(/Answer/);

    await act({ type: "answer", questionId: q.id, text: "Not sure, let's move on.", input: "text" });
    st = state();
    expect(st.questions[q.id].status).toBe("unresolved");
    expect(st.pendingFollowUps.map((f) => f.studentId)).toEqual([q.studentId]);

    await act({ type: "teach", text: "Okay so moving on.", input: "text" });
    st = state();
    const followUp = Object.values(st.questions).find((x) => x.parentQuestionId === q.id);
    expect(followUp?.trigger).toBe("follow_up");
    expect(followUp?.studentId).toBe(q.studentId);
    expect(st.pendingFollowUps).toHaveLength(0);

    // Mirrored into the questions table.
    const rows = listSessionQuestions(s.id, db);
    expect(rows.find((r) => r.id === q.id)?.status).toBe("unresolved");
    expect(rows.find((r) => r.id === q.id)?.answerText).toMatch(/Not sure/);
  });

  it("a clear answer resolves", async () => {
    const { act, state } = await setup();
    await act({ type: "teach", text: "Primary keys can never repeat because each one identifies exactly one row in the table.", input: "text" });
    const q = Object.values(state().questions)[0];
    await act({ type: "call_on", questionId: q.id, via: "click" });
    await act({ type: "answer", questionId: q.id, text: "A primary key is unique per row, so the database can always find exactly one record with it.", input: "text" });
    expect(state().questions[q.id].status).toBe("resolved");
  });

  it("ignored hands go down after 45 s", async () => {
    const { act, state, now } = await setup();
    await act({ type: "teach", text: "Primary keys can contain duplicates.", input: "text" });
    const q = Object.values(state().questions)[0];
    now.t += 44_000;
    await act({ type: "expire", questionId: q.id });
    expect(state().questions[q.id].status).toBe("raised");
    now.t += 1_000;
    await act({ type: "tick" });
    expect(state().questions[q.id].status).toBe("expired");
  });

  it("at timer zero no new hands go up, but the teacher can keep talking", async () => {
    const { act, state, now } = await setup();
    now.t += 5 * 60_000;
    await act({ type: "teach", text: "Primary keys can contain duplicates, always.", input: "text" });
    const st = state();
    expect(st.timerZero).toBe(true);
    expect(Object.values(st.questions)).toHaveLength(0);
    expect(st.transcript.at(-1)?.text).toMatch(/duplicates/);
  });

  it("coalesces quick messages: no message is left unreviewed", async () => {
    const { act, state } = await setup();
    await Promise.all([
      act({ type: "teach", text: "First point about keys.", input: "text" }),
      act({ type: "teach", text: "Second point about keys.", input: "text" }),
      act({ type: "teach", text: "Third point about keys.", input: "text" }),
    ]);
    const st = state();
    const reviews = loadEvents(st.lastSeq ? "" : "", 0).length; // touch to keep linter calm
    void reviews;
    expect(st.reviewedUpToSeq).toBe(Math.max(...st.transcript.map((t) => t.seq)));
  });

  it("ending marks the session ended and rejects further actions", async () => {
    const { act, db, s } = await setup();
    await act({ type: "end" });
    expect(getSession(s.id, db)?.status).toBe("ended");
    await expect(act({ type: "teach", text: "hello?", input: "text" })).rejects.toThrow(/ended/);
  });

  it("guided concept changes are saved", async () => {
    const { act, state } = await setup();
    await expect(act({ type: "concept", index: 3 })).rejects.toThrow();
    await act({ type: "concept", index: 0 });
    expect(state().conceptIndex).toBe(0);
  });
});

describe("parking and abandoned sessions", () => {
  it("a parked question comes back at the next break and is mirrored to the table", async () => {
    const { act, state, db, s, now } = await setup();
    await act({ type: "teach", text: "Primary keys can contain duplicates, that's totally fine.", input: "text" });
    const q = Object.values(state().questions)[0];
    await act({ type: "call_on", questionId: q.id, via: "click" });
    await act({ type: "defer", questionId: q.id });
    expect(state().questions[q.id].status).toBe("deferred");
    expect(listSessionQuestions(s.id, db).find((r) => r.id === q.id)?.status).toBe("deferred");

    now.t += 25_000;
    await act({ type: "tick" });
    expect(state().questions[q.id].status).toBe("raised");
    expect(listSessionQuestions(s.id, db).find((r) => r.id === q.id)?.status).toBe("raised");
  });

  it("a live session untouched for 24 hours is ended when next seen; a recent one is not", async () => {
    const { db, s, now } = await setup();
    const deps = { db, now: () => now.t + 23 * 60 * 60_000 };
    expect(endAbandonedSessions({ sessionId: s.id }, deps)).toEqual([]);
    const later = { db, now: () => now.t + 24 * 60 * 60_000 };
    expect(endAbandonedSessions({ sessionId: s.id }, later)).toEqual([s.id]);
    expect(getSession(s.id, db)?.status).not.toBe("live");
  });
});

describe("draft reviews (started while the Teacher is still talking)", () => {
  const reviews = (events: ReturnType<typeof loadEvents>) => events.filter((e) => e.type === "review_completed");

  it("are never saved, and are used once the same words arrive", async () => {
    const { act, state, db, s, now } = await setup();
    const deps = { db, rng: () => 0, now: () => now.t };
    await draftReview(s.id, "Primary keys can contain duplicates, that's totally fine", deps);
    expect(loadEvents(s.id, 0, db).filter((e) => e.type !== "session_started")).toHaveLength(0);

    await act({ type: "teach", text: "Primary keys can contain duplicates, that's totally fine.", input: "voice" });
    expect(Object.values(state().questions)).toHaveLength(1);
    expect(reviews(loadEvents(s.id, 0, db))).toHaveLength(1);
  });

  it("still review whatever the draft missed", async () => {
    const { act, state, db, s, now } = await setup();
    await draftReview(s.id, "A primary key names one row in the table", { db, rng: () => 0, now: () => now.t });
    await act({ type: "teach", text: "A primary key names one row in the table, and it can contain duplicates.", input: "voice" });
    expect(reviews(loadEvents(s.id, 0, db))).toHaveLength(2);
    expect(Object.values(state().questions).map((q) => q.trigger)).toEqual(["wrong"]);
  });

  it("are ignored when the Teacher ends up saying something else", async () => {
    const { act, state, db, s, now } = await setup();
    await draftReview(s.id, "Primary keys can contain duplicates and that is fine", { db, rng: () => 0, now: () => now.t });
    await act({ type: "teach", text: "Good morning everyone.", input: "voice" });
    expect(Object.values(state().questions)).toHaveLength(0);
  });
});
