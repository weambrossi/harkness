import { describe, expect, it } from "vitest";
import { conceptStrength, reports, sessions, type Session } from "@/db/schema";
import { createDb, type Db } from "@/lib/server/db";
import { createClassroom } from "@/lib/server/classrooms";
import { addConcept } from "@/lib/server/concepts/queries";
import { createSession } from "@/lib/server/session/create";
import { seatDefaultClass } from "@/lib/server/students";
import { activityRows } from "./activity";
import { homeView } from "./home";

function classroom(db: Db, name: string, titles: string[]) {
  const c = createClassroom({ name, color: "blue" }, db);
  seatDefaultClass(c.id, db);
  return { ...c, concepts: titles.map((t) => addConcept(c.id, t, db)) };
}

function past(db: Db, classroomId: string, at: number, status: Session["status"], overall?: number) {
  const s = db
    .insert(sessions)
    .values({ classroomId, mode: "open", timerMinutes: 5, status, startedAt: new Date(at), timerEndsAt: new Date(at) })
    .returning()
    .get();
  if (overall != null) {
    db.insert(reports)
      .values({ sessionId: s.id, overall, accuracy: 1, coverage: 1, resolving: 1, clarity: 1, coverageDetail: [], gaps: [], mistakes: [], model: "test" })
      .run();
  }
  return s;
}

describe("homeView", () => {
  it("reads recency, strength and the last time a concept was taught", () => {
    const db = createDb(":memory:");
    const bio = classroom(db, "Biology", ["Cells", "Respiration"]);
    const history = classroom(db, "History", ["Sources"]);
    const s = past(db, bio.id, 5000, "scored", 30);
    db.insert(conceptStrength)
      .values({ classroomId: bio.id, conceptId: bio.concepts[0].id, sessionId: s.id, rating: "weak", explainedScore: 20 })
      .run();

    const view = homeView(db);
    expect(view.upNext).toMatchObject({ kind: "teach", concept: { title: "Respiration" }, position: { number: 2, total: 2 } });
    expect(view.review).toMatchObject([{ status: "Weak", concept: { title: "Cells", lastTaughtAt: new Date(5000) } }]);
    expect(view.others).toMatchObject([{ classroom: { id: history.id }, concept: { title: "Sources" } }]);
    expect(view.students.length).toBeGreaterThan(0);
  });

  it("puts a live guided session first, with the concept being taught", async () => {
    const db = createDb(":memory:");
    const bio = classroom(db, "Biology", ["Cells", "Respiration"]);
    const s = await createSession(bio.id, { mode: "guided", timerMinutes: 5, conceptIds: [bio.concepts[1].id] }, db);
    expect(homeView(db).upNext).toMatchObject({
      kind: "live",
      session: { id: s.id, concept: { title: "Respiration" } },
      position: { number: 2, total: 2 },
    });
  });
});

describe("activityRows", () => {
  it("is empty without sessions", () => expect(activityRows(createDb(":memory:"))).toEqual([]));

  it("merges classrooms newest first and maps every status", () => {
    const db = createDb(":memory:");
    const a = classroom(db, "A", []);
    const b = classroom(db, "B", []);
    past(db, a.id, 1, "scored", 81);
    past(db, b.id, 2, "scoring_failed");
    past(db, a.id, 3, "scoring");
    past(db, b.id, 4, "ended");
    const live = past(db, a.id, 5, "live");

    const rows = activityRows(db);
    expect(rows.map((r) => [r.classroom.name, r.status, r.overall])).toEqual([
      ["A", "live", null],
      ["B", "scoring", null],
      ["A", "scoring", null],
      ["B", "failed", null],
      ["A", "scored", 81],
    ]);
    expect(rows[0].href).toBe(`/live/${live.id}`);
    expect(rows[4].href).toBe(`/classrooms/${a.id}/sessions/${rows[4].id}/report`);
  });
});
