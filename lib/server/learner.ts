import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { learners, type Learner } from "@/db/schema";
import { COOKIE_MAX_AGE, COOKIE_NAME, signLearnerId, verifyLearnerToken } from "@/lib/auth/token";
import { ExamItemsSchema, type ExamItem } from "@/lib/exam/items";
import { getDb } from "@/lib/server/db";

/** The student behind this request, or null. */
export async function currentLearner(): Promise<Learner | null> {
  const id = await verifyLearnerToken((await cookies()).get(COOKIE_NAME)?.value);
  if (!id) return null;
  return getDb().select().from(learners).where(eq(learners.id, id)).get() ?? null;
}

/** For pages: the student, or off to /join. */
export async function requireLearner(): Promise<Learner> {
  const learner = await currentLearner();
  if (!learner) redirect("/join");
  return learner;
}

export async function createLearnerSession(name: string): Promise<Learner> {
  const learner = getDb().insert(learners).values({ name: name.trim().slice(0, 60) }).returning().get();
  (await cookies()).set(COOKIE_NAME, await signLearnerId(learner.id), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: COOKIE_MAX_AGE,
    path: "/",
  });
  return learner;
}

export async function signOut() {
  (await cookies()).delete(COOKIE_NAME);
}

export function saveItems(learnerId: string, items: ExamItem[]): ExamItem[] {
  const parsed = ExamItemsSchema.parse(items);
  getDb().update(learners).set({ items: parsed }).where(eq(learners.id, learnerId)).run();
  return parsed;
}
