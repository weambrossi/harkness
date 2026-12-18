import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { materialChunks, materials, type Material } from "@/db/schema";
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
  type PromptMaterial,
} from "@/lib/server/ai/prompts/concepts";
import { planFirstRun, planMerge } from "@/lib/concepts/merge";
import { applyMergePlan, countAllConcepts, existingForMerge } from "./queries";
import { MissingEnvError } from "@/lib/server/env";
import { agentTopic } from "@/lib/material/notes";
import { ensureNotes, structureMaterial } from "@/lib/server/material/notes";
import { endProgress, logProgress, progressOf, startProgress } from "@/lib/server/material/progress";
import { background, isQueued, serialize } from "@/lib/server/queue";

/** Files are grouped up to this much source text per concept call. */
export const CONCEPT_BUDGET_TOKENS = 120_000;

/** A file's structured notes, as the concept jobs read them. */
function promptMaterial(m: Material, db: Db): PromptMaterial {
  const locators = new Map(
    db.select({ id: materialChunks.id, l: materialChunks.locator }).from(materialChunks).where(eq(materialChunks.materialId, m.id)).all().map((c) => [c.id, c.l]),
  );
  return {
    file: m.filename,
    subject: m.notes?.subject ?? m.filename,
    topics: (m.notes?.topics ?? []).map((t) => ({
      ...agentTopic(t, t.sources.flatMap((id) => locators.get(id) ?? [])),
      chunkIds: t.sources,
    })),
  };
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

  // Step 1: read each file into structured notes. One bad file doesn't stop the rest.
  const ready: Material[] = [];
  setStatus(pending.map((m) => m.id), "running", null, db);
  for (const m of pending) if (!progressOf(m.id)) startProgress(m.id);
  for (const m of pending) {
    try {
      ready.push({ ...m, notes: m.notes ?? (await structureMaterial(m, db)) });
    } catch (error) {
      console.error("[structureMaterial]", error);
      setStatus([m.id], "failed", errorMessage(error), db);
      endProgress(m.id);
    }
  }

  // Step 2: turn the notes into the classroom's concept list, in groups that fit the budget.
  const groups: Material[][] = [];
  let groupTokens = Infinity;
  for (const m of ready) {
    const tokens = Math.ceil(m.charCount / 4);
    if (groupTokens + tokens > CONCEPT_BUDGET_TOKENS) {
      groups.push([]);
      groupTokens = 0;
    }
    groups.at(-1)!.push(m);
    groupTokens += tokens;
  }

  for (const group of groups) {
    const ids = group.map((m) => m.id);
    const log = (titles: (string | undefined)[], done: boolean) => {
      for (const id of ids) {
        logProgress(id, { key: "concepts", text: "Choosing what you’ll teach", detail: titles.filter(Boolean).join(" · "), done });
      }
    };
    log([], false);
    try {
      const files = group.map((m) => promptMaterial(m, db));
      const valid = new Set(files.flatMap((f) => f.topics.flatMap((t) => t.chunkIds)));

      if (countAllConcepts(classroomId, db) === 0) {
        const { output } = await runJob({
          job: "extractConcepts",
          tier: "strong",
          schema: ExtractConceptsSchema,
          instructions: EXTRACT_INSTRUCTIONS,
          prompt: extractPrompt(classroom.name, files),
          timeoutMs: 180_000,
          onPartial: (p) => log((p.concepts ?? []).map((c) => (c?.summary ? c.title : undefined)), false),
        });
        applyMergePlan(classroomId, planFirstRun(output.concepts, valid), { markNew: false }, db);
      } else {
        const existing = existingForMerge(classroomId, db);
        const { output } = await runJob({
          job: "mergeConcepts",
          tier: "strong",
          schema: MergeConceptsSchema,
          instructions: MERGE_INSTRUCTIONS,
          prompt: mergePrompt(classroom.name, existing, files),
          timeoutMs: 180_000,
          onPartial: (p) => log((p.newConcepts ?? []).map((c) => (c?.summary ? c.title : undefined)), false),
        });
        applyMergePlan(classroomId, planMerge(existing, output, valid), { markNew: true }, db);
      }
      setStatus(ids, "done", null, db);
    } catch (error) {
      console.error("[refreshConcepts]", error);
      setStatus(ids, "failed", errorMessage(error), db);
    } finally {
      ids.forEach(endProgress);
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
  ensureNotes(classroomId, {}, db);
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
