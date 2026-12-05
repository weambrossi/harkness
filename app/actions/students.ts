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

function validate(settings: StudentSettings): string | undefined {
  const parsed = StudentSettingsSchema.safeParse(settings);
  return parsed.success ? undefined : z.prettifyError(parsed.error);
}

export async function seatPresetAction(classroomId: string, presetId: string) {
  seatStudent(classroomId, { source: "preset", sourceId: presetId });
  refreshBriefs(classroomId);
}

export async function seatSavedAction(classroomId: string, savedId: string) {
  seatStudent(classroomId, { source: "saved", sourceId: savedId });
  refreshBriefs(classroomId);
}

export async function seatDefaultClassAction(classroomId: string) {
  seatDefaultClass(classroomId);
  refreshBriefs(classroomId);
}

export async function seatCustomAction(classroomId: string, settings: StudentSettings): Promise<Result> {
  const error = validate(settings);
  if (error) return { error };
  seatStudent(classroomId, { source: "custom", settings });
  refreshBriefs(classroomId);
  return {};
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
  revalidatePath("/students");
  revalidatePath(`/classrooms/${classroomId}`, "layout");
}

export async function createSavedStudentAction(settings: StudentSettings): Promise<Result> {
  const error = validate(settings);
  if (error) return { error };
  createSavedStudent(settings);
  revalidatePath("/students");
  return {};
}

export async function updateSavedStudentAction(id: string, settings: StudentSettings): Promise<Result> {
  const error = validate(settings);
  if (error) return { error };
  updateSavedStudent(id, settings);
  revalidatePath("/students");
  return {};
}

export async function deleteSavedStudentAction(id: string) {
  deleteSavedStudent(id);
  revalidatePath("/students");
}
