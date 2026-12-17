"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClassroom, deleteClassroom, renameClassroom, ClassroomInputSchema } from "@/lib/server/classrooms";
import { seatStudent } from "@/lib/server/students";
import { ensureBriefs } from "@/lib/server/briefs";
import { background } from "@/lib/server/queue";

const MAX_SETUP_STUDENTS = 8;

export type FormState = { error?: string; fieldErrors?: Record<string, string> } | undefined;

/**
 * Setup flow: create the classroom and seat the picked students in one go,
 * returning the id so the client can then upload material to it.
 */
export async function setupClassroomAction(input: {
  name: string;
  color: string;
  students: { source: "preset" | "saved"; id: string }[];
}): Promise<{ id: string } | { fieldErrors: Record<string, string> }> {
  const parsed = ClassroomInputSchema.safeParse({ name: input.name, color: input.color });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors };
  }
  const classroom = createClassroom(parsed.data);
  for (const s of input.students.slice(0, MAX_SETUP_STUDENTS)) {
    seatStudent(classroom.id, { source: s.source, sourceId: s.id });
  }
  if (input.students.length) background("briefs", () => ensureBriefs(classroom.id));
  revalidatePath("/", "layout");
  return { id: classroom.id };
}

export async function renameClassroomAction(id: string, name: string): Promise<FormState> {
  const parsed = ClassroomInputSchema.shape.name.safeParse(name);
  if (!parsed.success) return { error: z.prettifyError(parsed.error) };
  renameClassroom(id, parsed.data);
  revalidatePath("/", "layout");
  return {};
}

export async function deleteClassroomAction(id: string) {
  await deleteClassroom(id);
  revalidatePath("/", "layout");
  redirect("/");
}
