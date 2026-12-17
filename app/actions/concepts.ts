"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  addConcept,
  addSubtopic,
  deleteConcept,
  deleteSubtopic,
  markConceptsSeen,
  moveConcept,
  renameSubtopic,
  updateConcept,
} from "@/lib/server/concepts/queries";
import { refreshConcepts, resetConceptStatus } from "@/lib/server/concepts/pipeline";
import { background, serialize } from "@/lib/server/queue";

const Title = z.string().trim().min(1, "Title can't be empty.").max(120);

function done(classroomId: string) {
  revalidatePath(`/classrooms/${classroomId}`, "layout");
}

export async function addConceptAction(classroomId: string, title: string) {
  const parsed = Title.safeParse(title);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  addConcept(classroomId, parsed.data);
  done(classroomId);
  return {};
}

export async function updateConceptAction(classroomId: string, conceptId: string, patch: { title?: string; summary?: string }) {
  if (patch.title != null) {
    const parsed = Title.safeParse(patch.title);
    if (!parsed.success) return { error: parsed.error.issues[0].message };
  }
  updateConcept(classroomId, conceptId, patch);
  done(classroomId);
  return {};
}

export async function deleteConceptAction(classroomId: string, conceptId: string) {
  deleteConcept(classroomId, conceptId);
  done(classroomId);
}

export async function moveConceptAction(classroomId: string, conceptId: string, toIndex: number) {
  moveConcept(classroomId, conceptId, toIndex);
  done(classroomId);
}

export async function addSubtopicAction(classroomId: string, conceptId: string, title: string) {
  const parsed = Title.safeParse(title);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  addSubtopic(classroomId, conceptId, parsed.data);
  done(classroomId);
  return {};
}

export async function renameSubtopicAction(classroomId: string, subtopicId: string, title: string) {
  const parsed = Title.safeParse(title);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  renameSubtopic(classroomId, subtopicId, parsed.data);
  done(classroomId);
  return {};
}

export async function deleteSubtopicAction(classroomId: string, subtopicId: string) {
  deleteSubtopic(classroomId, subtopicId);
  done(classroomId);
}

export async function rerunConceptsAction(classroomId: string) {
  resetConceptStatus(classroomId);
  background("concepts-rerun", () => serialize(`concepts:${classroomId}`, () => refreshConcepts(classroomId)));
  done(classroomId);
}

export async function markConceptsSeenAction(classroomId: string) {
  markConceptsSeen(classroomId);
}
