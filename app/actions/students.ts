"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createSavedStudent,
  deleteSavedStudent,
  removeStudent,
  saveToLibrary,
  seatDefaultClass,
  seatStudent,
  updateSavedStudent,
  updateStudent,
} from "@/lib/server/students";
import { ensureBriefs } from "@/lib/server/briefs";
import { background } from "@/lib/server/queue";
import { StudentSettingsSchema, type StudentSettings } from "@/lib/students/types";

type Result = { error?: string };

function refreshBriefs(classroomId: string) {
  background("briefs", () => ensureBriefs(classroomId));
  revalidatePath(`/classrooms/${classroomId}`, "layout");
}

/** Every classroom shows the saved students, so refresh them all. */
function revalidateSaved() {
  revalidatePath("/(app)/classrooms/[classroomId]", "layout");
}

function validate(settings: StudentSettings): string | undefined {
  const parsed = StudentSettingsSchema.safeParse(settings);
  return parsed.success ? undefined : z.prettifyError(parsed.error);
}

export type SeatPick = Parameters<typeof seatStudent>[1];

/** Seats every picked student at once, in the order they were picked. */
export async function seatStudentsAction(classroomId: string, picks: SeatPick[]): Promise<Result> {
  for (const p of picks) {
    const error = p.source === "custom" ? validate(p.settings) : undefined;
    if (error) return { error };
  }
  for (const p of picks) seatStudent(classroomId, p);
  refreshBriefs(classroomId);
  return {};
}

export async function seatDefaultClassAction(classroomId: string) {
  seatDefaultClass(classroomId);
  refreshBriefs(classroomId);
}

export async function updateStudentAction(classroomId: string, studentId: string, settings: StudentSettings): Promise<Result> {
  const error = validate(settings);
  if (error) return { error };
  updateStudent(classroomId, studentId, settings);
  refreshBriefs(classroomId);
  return {};
}

export async function removeStudentAction(classroomId: string, studentId: string) {
  removeStudent(classroomId, studentId);
  revalidatePath(`/classrooms/${classroomId}`, "layout");
}

export async function saveToLibraryAction(classroomId: string, studentId: string) {
  saveToLibrary(classroomId, studentId);
  revalidateSaved();
}

export async function createSavedStudentAction(settings: StudentSettings): Promise<Result> {
  const error = validate(settings);
  if (error) return { error };
  createSavedStudent(settings);
  revalidateSaved();
  return {};
}

export async function updateSavedStudentAction(id: string, settings: StudentSettings): Promise<Result> {
  const error = validate(settings);
  if (error) return { error };
  updateSavedStudent(id, settings);
  revalidateSaved();
  return {};
}

export async function deleteSavedStudentAction(id: string) {
  deleteSavedStudent(id);
  revalidateSaved();
}
