import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { conceptStrength, reports, sessionConcepts, sessions } from "@/db/schema";
import { createDb, type Db } from "@/lib/server/db";
import { createClassroom } from "@/lib/server/classrooms";
import { addConcept, deleteConcept } from "@/lib/server/concepts/queries";
import { seatDefaultClass } from "@/lib/server/students";
import { createSession } from "@/lib/server/session/create";
import { handleAction } from "@/lib/server/session/live";
import { scoreSession } from "@/lib/server/scoring/score";
import { classroomProgress } from "./progress";

describe("classroomProgress (M8 done-when, mock model)", () => {
  it("after 3 sessions that teach a concept badly, it shows as weak", async () => {
    const db = createDb(":memory:");
    const c = createClassroom({ name: "Databases", color: "blue" }, db);
    const keys = addConcept(c.id, "Primary keys", db);
    addConcept(c.id, "Indexes", db);
    const gone = addConcept(c.id, "Old topic", db);
    seatDefaultClass(c.id, db);

    for (let i = 0; i < 3; i++) {
      const s = await createSession(c.id, { mode: "guided", timerMinutes: 5, conceptIds: [keys.id] }, db);
      const deps = { db, rng: () => 1 }; // no hands, keep it simple
      await handleAction(s.id, { type: "teach", text: "Primary keys can contain duplicates.", input: "text" }, 0, deps);
      await handleAction(s.id, { type: "end" }, 0, deps);
      await scoreSession(s.id, db);
    }
    deleteConcept(c.id, gone.id, db);

    const p = classroomProgress(c.id, db);
    expect(p.sessionCount).toBe(3);
    expect(p.total).toBe(2);
    expect(p.taught).toBe(1);
    expect(p.concepts.find((k) => k.id === keys.id)?.rating).toBe("weak");
    expect(p.concepts.find((k) => k.title === "Indexes")?.rating).toBe("untaught");
    expect(p.trends.accuracy).toHaveLength(3);
  });
});

describe("classroomProgress for the concept road", () => {
  function teach(db: Db, classroomId: string, conceptId: string, at: number, mode: "guided" | "open" = "guided") {
    const start = new Date(at);
    const s = db
      .insert(sessions)
      .values({ classroomId, mode, timerMinutes: 5, status: "scoring", startedAt: start, timerEndsAt: start })
      .returning()
      .get();
    db.insert(sessionConcepts)
      .values({ sessionId: s.id, conceptId, position: mode === "guided" ? 0 : null, snapshot: { title: "", subtopics: [] } })
      .run();
    return s.id;
  }
  function score(db: Db, classroomId: string, conceptId: string, sessionId: string, value: number, overall: number) {
    db.insert(reports)
      .values({ sessionId, overall, accuracy: 1, coverage: 1, resolving: -1, clarity: 1, coverageDetail: [], gaps: [], mistakes: [], model: "m" })
      .run();
    db.insert(conceptStrength).values({ classroomId, conceptId, sessionId, rating: "okay", explainedScore: value }).run();
    db.update(sessions).set({ status: "scored" }).where(eq(sessions.id, sessionId)).run();
  }

  it("goes from scoring to scored, then keeps the score while a later session is scored, in either direction", () => {
    const db = createDb(":memory:");
    const c = createClassroom({ name: "Systems", color: "blue" }, db);
    const k = addConcept(c.id, "Memory layout", db);
    const read = () => classroomProgress(c.id, db).concepts[0];
    expect(read()).toMatchObject({ rating: "untaught", latestSession: null, scoringSince: null });

    const first = teach(db, c.id, k.id, 1000);
    expect(read()).toMatchObject({ rating: "untaught", score: null, scoringSince: new Date(1000) });
    score(db, c.id, k.id, first, 90, 50);
    expect(read()).toMatchObject({ rating: "strong", score: 90, scoringSince: null, latestSession: { id: first, overall: 50 } });

    const second = teach(db, c.id, k.id, 2000);
    expect(read()).toMatchObject({ rating: "strong", score: 90, scoringSince: new Date(2000), latestSession: { id: first } });
    score(db, c.id, k.id, second, 0, 12);
    expect(read()).toMatchObject({ rating: "weak", score: 30, sessions: 2, scoringSince: null, latestSession: { id: second, overall: 12 } });
  });

  it("doesn't tie an Open session being scored to every concept, or count a failed one as pending", () => {
    const db = createDb(":memory:");
    const c = createClassroom({ name: "Systems", color: "blue" }, db);
    const k = addConcept(c.id, "Memory layout", db);
    teach(db, c.id, k.id, 1000, "open");
    const failed = teach(db, c.id, k.id, 2000);
    db.update(sessions).set({ status: "scoring_failed" }).where(eq(sessions.id, failed)).run();
    expect(classroomProgress(c.id, db).concepts[0].scoringSince).toBeNull();
  });
});
