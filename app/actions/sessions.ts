"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSession, SessionSetupError, type CreateSessionInput } from "@/lib/server/session/create";

export async function startSessionAction(classroomId: string, input: CreateSessionInput): Promise<{ error?: string }> {
  let sessionId: string;
  try {
    const session = await createSession(classroomId, input);
    sessionId = session.id;
  } catch (error) {
    if (error instanceof SessionSetupError) return { error: error.message };
    console.error("[startSession]", error);
    return { error: "Couldn't start the session. Try again." };
  }
  revalidatePath(`/classrooms/${classroomId}/sessions`);
  redirect(`/live/${sessionId}`);
}
