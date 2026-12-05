"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClassroom, deleteClassroom, renameClassroom, ClassroomInputSchema } from "@/lib/server/classrooms";

export type FormState = { error?: string; fieldErrors?: Record<string, string> } | undefined;

export async function createClassroomAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = ClassroomInputSchema.safeParse({
    name: formData.get("name"),
    color: formData.get("color"),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors };
  }
  const classroom = createClassroom(parsed.data);
  revalidatePath("/", "layout");
  redirect(`/classrooms/${classroom.id}/material`);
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
