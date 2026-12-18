import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { materialChunks, materials, type Material } from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";
import { runJob } from "@/lib/server/ai/run";
import type { Tier } from "@/lib/server/ai/models";
import { NOTES_INSTRUCTIONS, OVERVIEW_INSTRUCTIONS, notesPrompt } from "@/lib/server/ai/prompts/notes";
import { agentTopic, MaterialNotesSchema, sourceLabel, type MaterialNotes } from "@/lib/material/notes";
import type { Locator } from "@/lib/material/types";
import { background, serialize } from "@/lib/server/queue";
import { endProgress, logProgress, progressOf, startProgress } from "./progress";
import { getMaterial, listChunks } from "./service";

/** How much of a file goes into each model call, and how many calls run at once. */
const PART_TOKENS = 12_000;
const PARALLEL_PARTS = 10;

/**
 * Reads one whole file into structured notes and stores them. Throws if the
 * model fails. A file that fits in one part (most lectures) gets the strong
 * model; longer ones are read in parallel by the fast one.
 */
export async function structureMaterial(material: Material, db: Db = getDb()): Promise<MaterialNotes> {
  const parts: ReturnType<typeof listChunks>[] = [];
  let size = Infinity;
  for (const c of listChunks(material.id, db)) {
    if (size + c.tokenEstimate > PART_TOKENS) {
      parts.push([]);
      size = 0;
    }
    parts.at(-1)!.push(c);
    size += c.tokenEstimate;
  }

  const total = parts.length;
  const results = await mapPool(parts, PARALLEL_PARTS, async (part, index) => {
    if (total === 1) return structurePart(material, part, { index, total }, "strong");
    try {
      return await structurePart(material, part, { index, total }, "fast");
    } catch (error) {
      // Never leave a gap: a part the fast model can't do goes to the strong one.
      console.warn(`[structureMaterial] part ${index + 1}/${total} retried`, error);
      return structurePart(material, part, { index, total }, "strong");
    }
  });

  const topics = results.flatMap((r) => r.topics);
  const head = total === 1 ? results[0] : await summariseFile(material, topics);
  const notes: MaterialNotes = { subject: head?.subject ?? material.filename, overview: head?.overview ?? "", topics };
  db.update(materials).set({ notes }).where(eq(materials.id, material.id)).run();
  return notes;
}

/** Title and overview for a file read in parts, from every part's topics. */
async function summariseFile(material: Material, topics: MaterialNotes["topics"]) {
  const line = { key: "overview", text: "Writing the overview" };
  logProgress(material.id, { ...line, done: false });
  const { output } = await runJob({
    job: "summariseFile",
    tier: "fast",
    schema: MaterialNotesSchema.pick({ subject: true, overview: true }),
    instructions: OVERVIEW_INSTRUCTIONS,
    prompt: `File: ${material.filename}\n\n${topics.map((t) => `- ${t.title}: ${t.summary}`).join("\n")}`,
    timeoutMs: 60_000,
  });
  logProgress(material.id, { ...line, detail: output.overview, done: true });
  return output;
}

/** Runs `fn` over every item, at most `limit` at a time, keeping order. Stops starting work after a failure. */
async function mapPool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (next < items.length && !failed) {
      const i = next++;
      try {
        out[i] = await fn(items[i], i);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

async function structurePart(
  material: Material,
  chunks: { id: string; locator: Locator; text: string }[],
  part: { index: number; total: number },
  tier: Tier,
): Promise<MaterialNotes> {
  // Short refs ("c3") are quicker and safer for the model to copy than real ids.
  const byRef = new Map(chunks.map((c, i) => [`c${i + 1}`, c]));
  const found = (refs: (string | undefined)[] | undefined) => (refs ?? []).flatMap((r) => byRef.get(r ?? "") ?? []);
  const where = sourceLabel(chunks.map((c) => c.locator));
  const reading = { key: `part-${part.index}`, text: `Reading ${where || "the text"}` };
  logProgress(material.id, { ...reading, done: false });

  const { output } = await runJob({
    job: "structureMaterial",
    tier,
    schema: MaterialNotesSchema,
    instructions: NOTES_INSTRUCTIONS,
    prompt: notesPrompt(
      material.filename,
      part,
      [...byRef].map(([id, c]) => ({ id, materialName: material.filename, locator: c.locator, text: c.text })),
    ),
    timeoutMs: 240_000,
    onPartial: (partial) => {
      const topics = partial.topics ?? [];
      topics.forEach((t, i) => {
        // The title is still being typed until the next field starts.
        if (!t?.title || !t.sources) return;
        logProgress(material.id, { ...reading, done: true });
        const at = t.summary ? sourceLabel(found(t.sources).map((c) => c.locator)) : "";
        logProgress(material.id, {
          key: `topic-${part.index}-${i}`,
          text: at ? `${t.title} (${at})` : t.title,
          detail: t.summary,
          done: i < topics.length - 1,
        });
      });
    },
  });

  logProgress(material.id, { ...reading, done: true });
  const topics = output.topics.map((t) => ({ ...t, sources: [...new Set(found(t.sources).map((c) => c.id))] }));
  topics.forEach((t, i) => {
    const at = sourceLabel(found(output.topics[i].sources).map((c) => c.locator));
    logProgress(material.id, { key: `topic-${part.index}-${i}`, text: at ? `${t.title} (${at})` : t.title, detail: t.summary, done: true });
  });
  return { ...output, topics };
}

/* ───────────── Files read before notes existed ───────────── */

const tries = globalThis as unknown as { harknessNotesTried?: Set<string> };
const tried: Set<string> = (tries.harknessNotesTried ??= new Set());

/** Writes notes for finished files that have none. Tries each file once per run of the app. */
export function ensureNotes(classroomId: string, opts: { retryId?: string } = {}, db: Db = getDb()) {
  if (opts.retryId) tried.delete(opts.retryId);
  const missing = db
    .select()
    .from(materials)
    .where(and(eq(materials.classroomId, classroomId), eq(materials.status, "extracted"), eq(materials.conceptsStatus, "done")))
    .all()
    .filter((m) => !m.notes && !tried.has(m.id) && !progressOf(m.id));
  for (const m of missing) {
    tried.add(m.id);
    startProgress(m.id);
    background("notes", () =>
      serialize(`concepts:${classroomId}`, async () => {
        try {
          if (getMaterial(m.id, db)) await structureMaterial(m, db);
        } finally {
          endProgress(m.id);
        }
      }),
    );
  }
}

/* ───────────── What agents read ───────────── */

export type AgentExcerpt = { id: string; chunkIds: string[]; materialId: string; locator: Locator; text: string };

/**
 * Structured JSON for the topics behind these chunks, one excerpt per topic.
 * Chunks no topic covers fall back to their original text.
 */
export function agentExcerpts(chunkIds: string[], db: Db = getDb()): AgentExcerpt[] {
  if (!chunkIds.length) return [];
  const rows = db.select().from(materialChunks).where(inArray(materialChunks.id, chunkIds)).all();
  const wanted = chunkIds.flatMap((id) => rows.find((r) => r.id === id) ?? []);
  const files = new Map<string, { topics: MaterialNotes["topics"]; locators: Map<string, Locator> }>();
  for (const materialId of new Set(wanted.map((c) => c.materialId))) {
    files.set(materialId, {
      topics: getMaterial(materialId, db)?.notes?.topics ?? [],
      locators: new Map(listChunks(materialId, db).map((c) => [c.id, c.locator])),
    });
  }

  const out = new Map<string, AgentExcerpt>();
  for (const c of wanted) {
    const file = files.get(c.materialId)!;
    const topics = file.topics.filter((t) => t.sources.includes(c.id));
    if (!topics.length) out.set(c.id, { id: c.id, chunkIds: [c.id], materialId: c.materialId, locator: c.locator, text: c.text });
    for (const t of topics) {
      const key = `${c.materialId}:${file.topics.indexOf(t)}`;
      if (out.has(key)) continue;
      const locators = t.sources.flatMap((id) => file.locators.get(id) ?? []);
      out.set(key, {
        id: c.id,
        chunkIds: t.sources,
        materialId: c.materialId,
        locator: c.locator,
        text: JSON.stringify(agentTopic(t, locators)),
      });
    }
  }
  return [...out.values()];
}
