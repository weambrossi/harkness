import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb } from "@/lib/server/db";
import { createClassroom } from "@/lib/server/classrooms";
import { addConcept, addSubtopic } from "@/lib/server/concepts/queries";
import { seatDefaultClass } from "@/lib/server/students";
import { createSession } from "@/lib/server/session/create";
import { handleAction } from "@/lib/server/session/live";
import { getSession, listSessionQuestions } from "@/lib/server/session/store";
import { conceptStrength, reports } from "@/db/schema";
import { scoreSession } from "./score";

describe("scoreSession (mock model)", () => {
  it("writes a report whose mistakes and gaps match the session", async () => {
    const db = createDb(":memory:");
    const c = createClassroom({ name: "Databases", color: "blue" }, db);
    const keys = addConcept(c.id, "Primary keys", db);
    addSubtopic(c.id, keys.id, "Uniqueness", db);
    addSubtopic(c.id, keys.id, "Composite keys", db);
    seatDefaultClass(c.id, db);
    const s = await createSession(c.id, { mode: "guided", timerMinutes: 5, conceptIds: [keys.id] }, db);
    const deps = { db, rng: () => 0 };

    const events = await handleAction(s.id, { type: "teach", text: "Primary keys can contain duplicates.", input: "text" }, 0, deps);
    const raised = events.find((e) => e.type === "hand_raised")!;
    const qid = (raised.payload as { questionId: string }).questionId;
    await handleAction(s.id, { type: "call_on", questionId: qid, via: "click" }, 0, deps);
    await handleAction(s.id, { type: "answer", questionId: qid, text: "Not sure, let's move on.", input: "text" }, 0, deps);
    await handleAction(s.id, { type: "end" }, 0, deps);

    await scoreSession(s.id, db);

    expect(getSession(s.id, db)?.status).toBe("scored");
    const report = db.select().from(reports).where(eq(reports.sessionId, s.id)).get()!;
    expect(report.mistakes).toHaveLength(1);
    expect(report.mistakes[0].statement).toMatch(/duplicates/);
    expect(report.mistakes[0].eventId).not.toBe("");
    expect(report.gaps.map((g) => g.text).join(" ")).toMatch(/Composite keys/);
    expect(report.coverage).toBe(50);
    expect(report.overall).toBeGreaterThan(0);

    const q = listSessionQuestions(s.id, db).find((x) => x.id === qid)!;
    expect(q.finalScore).toBe(25);
    expect(q.finalFeedback).toBeTruthy();

    const strength = db.select().from(conceptStrength).where(eq(conceptStrength.sessionId, s.id)).all();
    expect(strength.map((r) => r.rating)).toEqual(["weak"]);

    // Scoring again is a no-op (no duplicate report).
    await scoreSession(s.id, db);
    expect(db.select().from(reports).where(eq(reports.sessionId, s.id)).all()).toHaveLength(1);
  });
});
