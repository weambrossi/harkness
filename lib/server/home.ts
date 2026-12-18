import "server-only";
import { asc, eq } from "drizzle-orm";
import { sessionConcepts, type Session } from "@/db/schema";
import { isReadingMaterial } from "@/lib/classrooms/setup";
import { planHome, type HomeClassroom, type LiveSession } from "@/lib/home/plan";
import { listClassrooms } from "@/lib/server/classrooms";
import { getDb, type Db } from "@/lib/server/db";
import { listMaterials } from "@/lib/server/material/service";
import { classroomProgress } from "@/lib/server/progress";
import { sessionHistory } from "@/lib/server/session/history";
import { listStudents } from "@/lib/server/students";

function liveSession(session: Session, db: Db): LiveSession {
  const picked =
    session.mode === "guided"
      ? db
          .select()
          .from(sessionConcepts)
          .where(eq(sessionConcepts.sessionId, session.id))
          .orderBy(asc(sessionConcepts.position))
          .all()
      : [];
  const current = picked[session.currentConceptIndex];
  return {
    id: session.id,
    startedAt: session.startedAt,
    concept: current ? { id: current.conceptId, title: current.snapshot.title } : null,
    conceptIds: picked.map((c) => c.conceptId),
  };
}

/** Everything the home page shows: the plan, and the class to draw on its card. */
export function homeView(db: Db = getDb()) {
  const seated = new Map<string, ReturnType<typeof listStudents>>();
  const classrooms = listClassrooms(db).map(({ id, name, color }): HomeClassroom => {
    const history = sessionHistory(id, db);
    const live = history.find((h) => h.session.status === "live")?.session;
    const materials = listMaterials(id, db);
    const students = listStudents(id, db);
    seated.set(id, students);
    return {
      id,
      name,
      color,
      concepts: classroomProgress(id, db).concepts,
      studentCount: students.length,
      materialCount: materials.length,
      reading: isReadingMaterial(materials),
      lastSessionAt: history[0]?.session.startedAt ?? null,
      live: live ? liveSession(live, db) : null,
    };
  });

  const plan = planHome(classrooms);
  const students = plan.upNext ? (seated.get(plan.upNext.classroom.id) ?? []) : [];
  return { ...plan, students: students.map((s) => ({ id: s.id, avatar: s.avatar })) };
}
