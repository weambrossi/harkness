import { describe, expect, it } from "vitest";
import { createDb } from "@/lib/server/db";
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
