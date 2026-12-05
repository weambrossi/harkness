import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { materialChunks, materials } from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";
import { getClassroom } from "@/lib/server/classrooms";
import { runJob, AiJobError } from "@/lib/server/ai/run";
import {
  EXTRACT_INSTRUCTIONS,
  ExtractConceptsSchema,
  MERGE_INSTRUCTIONS,
  MergeConceptsSchema,
  extractPrompt,
  mergePrompt,
  type PromptChunk,
} from "@/lib/server/ai/prompts/concepts";
import { planFirstRun, planMerge } from "@/lib/concepts/merge";
import { applyMergePlan, countAllConcepts, existingForMerge } from "./queries";
import { MissingEnvError } from "@/lib/server/env";
import { background, isQueued, serialize } from "@/lib/server/queue";

/** Token budget for one concept call; larger material is processed per file. */
export const CONCEPT_BUDGET_TOKENS = 120_000;

/** Evenly sample chunks so a single huge file fits the budget. */
export function fitToBudget<T extends { tokenEstimate: number }>(chunks: T[], budget: number): T[] {
  const total = chunks.reduce((n, c) => n + c.tokenEstimate, 0);
  if (total <= budget) return chunks;
  const keepRatio = budget / total;
  const out: T[] = [];
  let acc = 0;
  chunks.forEach((c, i) => {
    acc += keepRatio;
    if (acc >= 1 || i === 0) {
      out.push(c);
      acc -= 1;
    }
  });
  return out;
}

function chunksFor(materialIds: string[], db: Db) {
  if (!materialIds.length) return [];
  return db
    .select({
      id: materialChunks.id,
      materialId: materialChunks.materialId,
      locator: materialChunks.locator,
      text: materialChunks.text,
      tokenEstimate: materialChunks.tokenEstimate,
      materialName: materials.filename,
    })
    .from(materialChunks)
    .innerJoin(materials, eq(materials.id, materialChunks.materialId))
    .where(inArray(materialChunks.materialId, materialIds))
    .orderBy(asc(materials.createdAt), asc(materialChunks.ordinal))
    .all();
}

function setStatus(ids: string[], status: "pending" | "running" | "done" | "failed", error: string | null, db: Db) {
  if (!ids.length) return;
  db.update(materials).set({ conceptsStatus: status, conceptsError: error }).where(inArray(materials.id, ids)).run();
}

function errorMessage(error: unknown): string {
  if (error instanceof MissingEnvError) return "Add your OpenRouter key to .env.local to pull concepts.";
  if (error instanceof AiJobError && error.kind === "timeout") return "The model took too long. Retry in a moment.";
  return "Couldn't pull concepts from this file. Retry in a moment.";
}

/**
 * Bring the concept list up to date with every extracted material that hasn't
 * been through concept extraction yet. First run → A1 (extract); later → A2 (merge).
 * Must run serialized per classroom (see lib/server/material/ingest.ts).
 */
export async function refreshConcepts(classroomId: string, db: Db = getDb()): Promise<void> {
  const classroom = getClassroom(classroomId, db);
  if (!classroom) return;

  const pending = db
    .select()
    .from(materials)
    .where(and(eq(materials.classroomId, classroomId), eq(materials.status, "extracted")))
    .orderBy(asc(materials.createdAt))
    .all()
    .filter((m) => m.conceptsStatus !== "done");
  if (!pending.length) return;

  // Batch materials into groups that fit the budget (one big file = its own group).
  const groups: string[][] = [];
  let group: string[] = [];
  let groupTokens = 0;
  for (const m of pending) {
    const tokens = Math.ceil(m.charCount / 4);
    if (group.length && groupTokens + tokens > CONCEPT_BUDGET_TOKENS) {
      groups.push(group);
      group = [];
      groupTokens = 0;
    }
    group.push(m.id);
    groupTokens += tokens;
  }
  if (group.length) groups.push(group);

  for (const ids of groups) {
    setStatus(ids, "running", null, db);
    try {
      const rows = fitToBudget(chunksFor(ids, db), CONCEPT_BUDGET_TOKENS);
      const chunks: PromptChunk[] = rows.map((r) => ({ id: r.id, materialName: r.materialName, locator: r.locator, text: r.text }));
      const valid = new Set(rows.map((r) => r.id));

      if (countAllConcepts(classroomId, db) === 0) {
        const { output } = await runJob({
          job: "extractConcepts",
          tier: "strong",
          schema: ExtractConceptsSchema,
          instructions: EXTRACT_INSTRUCTIONS,
          prompt: extractPrompt(classroom.name, chunks),
          timeoutMs: 180_000,
        });
        applyMergePlan(classroomId, planFirstRun(output.concepts, valid), { markNew: false }, db);
      } else {
        const existing = existingForMerge(classroomId, db);
        const { output } = await runJob({
          job: "mergeConcepts",
          tier: "strong",
          schema: MergeConceptsSchema,
          instructions: MERGE_INSTRUCTIONS,
          prompt: mergePrompt(classroom.name, existing, chunks),
          timeoutMs: 180_000,
        });
        applyMergePlan(classroomId, planMerge(existing, output, valid), { markNew: true }, db);
      }
      setStatus(ids, "done", null, db);
    } catch (error) {
      console.error("[refreshConcepts]", error);
      setStatus(ids, "failed", errorMessage(error), db);
    }
  }
}

/**
 * Recovery after a server restart: if a material is waiting for concepts (or was
 * "running" when the process died) and nothing is queued, queue it now.
 */
export function ensureConceptsQueued(classroomId: string, db: Db = getDb()) {
  const key = `concepts:${classroomId}`;
  if (isQueued(key)) return;
  const stuck = db
    .select({ id: materials.id, s: materials.conceptsStatus })
    .from(materials)
    .where(and(eq(materials.classroomId, classroomId), eq(materials.status, "extracted")))
    .all()
    .filter((m) => m.s === "pending" || m.s === "running");
  if (!stuck.length) return;
  background("concepts-recover", () => serialize(key, () => refreshConcepts(classroomId)));
}

/** "Re-run": mark every extracted material as needing concepts again (used when the list is empty). */
export function resetConceptStatus(classroomId: string, db: Db = getDb()) {
  db.update(materials)
    .set({ conceptsStatus: "pending", conceptsError: null })
    .where(and(eq(materials.classroomId, classroomId), eq(materials.status, "extracted")))
    .run();
}
