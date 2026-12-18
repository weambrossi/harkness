import "server-only";
import { and, asc, eq, max } from "drizzle-orm";
import { presets, savedStudents, students, type Student } from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";
import { StudentSettingsSchema, type StudentSettings } from "@/lib/students/types";
import { DEFAULT_CLASS } from "@/db/seed/presets";

const settingsOf = (row: StudentSettings): StudentSettings => ({
  name: row.name,
  avatar: row.avatar,
  persona: row.persona,
  personaNotes: row.personaNotes,
  knowledgeLevel: row.knowledgeLevel,
  voiceId: row.voiceId,
});

/** What the student picker shows for a preset or saved student. */
export const toPickView = (row: StudentSettings & { id: string }) => ({
  id: row.id,
  name: row.name,
  avatar: row.avatar,
  persona: row.persona,
  knowledgeLevel: row.knowledgeLevel,
  personaNotes: row.personaNotes,
});

export function listPresets(db: Db = getDb()) {
  return db.select().from(presets).orderBy(asc(presets.id)).all();
}

export function listSavedStudents(db: Db = getDb()) {
  return db.select().from(savedStudents).orderBy(asc(savedStudents.createdAt)).all();
}

export function listStudents(classroomId: string, db: Db = getDb()): Student[] {
  return db.select().from(students).where(eq(students.classroomId, classroomId)).orderBy(asc(students.seatIndex)).all();
}

export function getStudent(classroomId: string, studentId: string, db: Db = getDb()) {
  return db
    .select()
    .from(students)
    .where(and(eq(students.id, studentId), eq(students.classroomId, classroomId)))
    .get();
}

function nextSeat(classroomId: string, db: Db) {
  const row = db.select({ m: max(students.seatIndex) }).from(students).where(eq(students.classroomId, classroomId)).get();
  return (row?.m ?? -1) + 1;
}

/** Seat a copy of a preset or saved student; edits to the copy never change the source. */
export function seatStudent(
  classroomId: string,
  from: { source: "preset" | "saved"; sourceId: string } | { source: "custom"; settings: StudentSettings },
  db: Db = getDb(),
): Student | null {
  let settings: StudentSettings;
  let sourceId: string | null = null;
  if (from.source === "custom") {
    settings = StudentSettingsSchema.parse(from.settings);
  } else {
    const table = from.source === "preset" ? presets : savedStudents;
    const row = db.select().from(table).where(eq(table.id, from.sourceId)).get();
    if (!row) return null;
    settings = settingsOf(row);
    sourceId = row.id;
  }
  return db
    .insert(students)
    .values({ classroomId, source: from.source, sourceId, ...settings, seatIndex: nextSeat(classroomId, db) })
    .returning()
    .get();
}

export function seatDefaultClass(classroomId: string, db: Db = getDb()) {
  return DEFAULT_CLASS.map((id) => seatStudent(classroomId, { source: "preset", sourceId: id }, db)).filter(Boolean);
}

export function updateStudent(classroomId: string, studentId: string, input: StudentSettings, db: Db = getDb()) {
  const settings = StudentSettingsSchema.parse(input);
  return db
    .update(students)
    .set(settings)
    .where(and(eq(students.id, studentId), eq(students.classroomId, classroomId)))
    .returning()
    .get();
}

export function removeStudent(classroomId: string, studentId: string, db: Db = getDb()) {
  db.transaction((tx) => {
    tx.delete(students).where(and(eq(students.id, studentId), eq(students.classroomId, classroomId))).run();
    const rest = tx
      .select({ id: students.id })
      .from(students)
      .where(eq(students.classroomId, classroomId))
      .orderBy(asc(students.seatIndex))
      .all();
    rest.forEach((r, i) => tx.update(students).set({ seatIndex: i }).where(eq(students.id, r.id)).run());
  });
}

/** Copies a seated student's settings into the Teacher's library. */
export function saveToLibrary(classroomId: string, studentId: string, db: Db = getDb()) {
  const s = getStudent(classroomId, studentId, db);
  if (!s) return null;
  return db.insert(savedStudents).values(settingsOf(s)).returning().get();
}

export function createSavedStudent(input: StudentSettings, db: Db = getDb()) {
  return db.insert(savedStudents).values(StudentSettingsSchema.parse(input)).returning().get();
}

export function updateSavedStudent(id: string, input: StudentSettings, db: Db = getDb()) {
  return db.update(savedStudents).set(StudentSettingsSchema.parse(input)).where(eq(savedStudents.id, id)).returning().get();
}

export function deleteSavedStudent(id: string, db: Db = getDb()) {
  db.delete(savedStudents).where(eq(savedStudents.id, id)).run();
}
