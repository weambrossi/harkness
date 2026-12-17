import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { classrooms } from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";
import { deleteUploadFolder } from "@/lib/server/files";
import { normalizeColor } from "@/lib/palette";

export const ClassroomInputSchema = z.object({
  name: z.string().trim().min(1, "Give the classroom a name.").max(80, "Keep the name under 80 characters."),
  color: z
    .string()
    .transform((v, ctx) => {
      const c = normalizeColor(v);
      if (!c) ctx.addIssue({ code: "custom", message: "Pick a palette colour or a hex colour like #3a7bd5." });
      return c ?? z.NEVER;
    }),
});

export function listClassrooms(db: Db = getDb()) {
  return db.select().from(classrooms).orderBy(asc(classrooms.createdAt)).all();
}

export function getClassroom(id: string, db: Db = getDb()) {
  return db.select().from(classrooms).where(eq(classrooms.id, id)).get();
}

/** Case-insensitive name lookup, used to stop two classrooms sharing a name. */
export function findClassroomByName(name: string, db: Db = getDb()) {
  return db
    .select()
    .from(classrooms)
    .where(sql`lower(${classrooms.name}) = lower(${name.trim()})`)
    .get();
}

export function createClassroom(input: z.input<typeof ClassroomInputSchema>, db: Db = getDb()) {
  const data = ClassroomInputSchema.parse(input);
  return db.insert(classrooms).values(data).returning().get();
}

export function renameClassroom(id: string, name: string, db: Db = getDb()) {
  const parsed = ClassroomInputSchema.shape.name.parse(name);
  return db.update(classrooms).set({ name: parsed }).where(eq(classrooms.id, id)).returning().get();
}

/** Deletes the classroom and everything it owns (material, concepts, students, sessions, reports, files). */
export async function deleteClassroom(id: string, db: Db = getDb()) {
  const deleted = db.delete(classrooms).where(eq(classrooms.id, id)).returning().get();
  if (deleted) await deleteUploadFolder(id);
  return Boolean(deleted);
}
