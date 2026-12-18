"use server";

import { revalidatePath } from "next/cache";
import { ensureNotes } from "@/lib/server/material/notes";

/** Writes a file's outline again after a failed try. */
export async function retryNotesAction(classroomId: string, materialId: string) {
  ensureNotes(classroomId, { retryId: materialId });
  revalidatePath(`/classrooms/${classroomId}/material/${materialId}`);
}
