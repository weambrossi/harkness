"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/server/db";
import { sessions } from "@/db/schema";
import { queueScoring } from "@/lib/server/scoring/score";

export async function retryScoringAction(sessionId: string) {
  const db = getDb();
  const s = db.select().from(sessions).where(eq(sessions.id, sessionId)).get();
  if (!s || s.status === "live") return;
  db.update(sessions).set({ status: "scoring", scoringError: null }).where(eq(sessions.id, sessionId)).run();
  queueScoring(sessionId);
  revalidatePath(`/classrooms/${s.classroomId}/sessions/${sessionId}/report`);
}
