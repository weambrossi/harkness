"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createClassroom,
  deleteClassroom,
  findClassroomByName,
  renameClassroom,
  ClassroomInputSchema,
} from "@/lib/server/classrooms";
import { setupHiddenCookie } from "@/lib/classrooms/setup";

export type FormState = { error?: string; fieldErrors?: Record<string, string> } | undefined;

export type CreateClassroomResult = { id: string } | { fieldErrors: Partial<Record<"name" | "color", string>> };

/**
 * Creates an empty classroom. Material and students are added afterwards from
 * the classroom itself, in any order (see SetupChecklist).
 */
export async function createClassroomAction(input: { name: string; color: string }): Promise<CreateClassroomResult> {
  const parsed = ClassroomInputSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<"name" | "color", string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] === "color" ? "color" : "name";
      fieldErrors[key] ??= issue.message;
    }
    return { fieldErrors };
  }
  if (findClassroomByName(parsed.data.name)) {
    return { fieldErrors: { name: `You already have a classroom called “${parsed.data.name}”. Try adding a period or year.` } };
  }
  const classroom = createClassroom(parsed.data);
  revalidatePath("/", "layout");
  return { id: classroom.id };
}

/** Hides the setup checklist for one classroom (remembered in a cookie). */
export async function hideSetupChecklistAction(classroomId: string) {
  (await cookies()).set(setupHiddenCookie(classroomId), "1", {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  revalidatePath(`/classrooms/${classroomId}`, "layout");
}

export async function renameClassroomAction(id: string, name: string): Promise<FormState> {
  const parsed = ClassroomInputSchema.shape.name.safeParse(name);
  if (!parsed.success) return { error: z.prettifyError(parsed.error) };
  const existing = findClassroomByName(parsed.data);
  if (existing && existing.id !== id) return { error: `You already have a classroom called “${parsed.data}”.` };
  renameClassroom(id, parsed.data);
  revalidatePath("/", "layout");
  return {};
}

export async function deleteClassroomAction(id: string) {
  await deleteClassroom(id);
  revalidatePath("/", "layout");
  redirect("/");
}
