import "server-only";
import { desc, eq } from "drizzle-orm";
import { reports, sessions } from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";

/** A classroom's sessions, newest first, each with its report once scored. */
export function sessionHistory(classroomId: string, db: Db = getDb()) {
  return db
    .select({ session: sessions, report: reports })
    .from(sessions)
    .leftJoin(reports, eq(reports.sessionId, sessions.id))
    .where(eq(sessions.classroomId, classroomId))
    .orderBy(desc(sessions.startedAt))
    .all();
}
