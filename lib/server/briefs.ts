import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { materialChunks, materials, studentBriefs, type Student, type StudentBriefRow } from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";
import { getClassroom } from "@/lib/server/classrooms";
import { listConcepts } from "@/lib/server/concepts/queries";
import { listStudents } from "@/lib/server/students";
import { runJob } from "@/lib/server/ai/run";
import { BRIEF_INSTRUCTIONS, briefPrompt } from "@/lib/server/ai/prompts/brief";
import { StudentBriefSchema } from "@/lib/students/brief";
import { briefHash } from "@/lib/briefHash";
import type { PromptChunk } from "@/lib/server/ai/prompts/concepts";
import { serialize } from "@/lib/server/queue";

const EXCERPT_BUDGET_TOKENS = 20_000;

type BriefContext = {
  classroomName: string;
  concepts: ReturnType<typeof listConcepts>;
  materialIds: string[];
  excerpts: PromptChunk[];
};

function buildContext(classroomId: string, db: Db): BriefContext | null {
  const classroom = getClassroom(classroomId, db);
  if (!classroom) return null;
  const concepts = listConcepts(classroomId, db);
  const mats = db
    .select({ id: materials.id, filename: materials.filename })
    .from(materials)
    .where(and(eq(materials.classroomId, classroomId), eq(materials.status, "extracted")))
    .all();

  // Excerpts: the first source chunk of each concept, then more until the budget.
  const wanted = concepts.flatMap((c) => c.sourceChunkIds.slice(0, 2));
  const rows = wanted.length
    ? db
        .select({ id: materialChunks.id, materialId: materialChunks.materialId, locator: materialChunks.locator, text: materialChunks.text, tokens: materialChunks.tokenEstimate })
        .from(materialChunks)
        .where(inArray(materialChunks.id, wanted))
        .all()
    : [];
  const names = new Map(mats.map((m) => [m.id, m.filename]));
  const excerpts: PromptChunk[] = [];
  let used = 0;
  for (const id of wanted) {
    const r = rows.find((x) => x.id === id);
    if (!r || excerpts.some((e) => e.id === id)) continue;
    if (used + r.tokens > EXCERPT_BUDGET_TOKENS) break;
    used += r.tokens;
    excerpts.push({ id: r.id, materialName: names.get(r.materialId) ?? "material", locator: r.locator, text: r.text });
  }

  return { classroomName: classroom.name, concepts, materialIds: mats.map((m) => m.id), excerpts };
}

function hashFor(student: Student, ctx: BriefContext) {
  return briefHash({
    student: { name: student.name, persona: student.persona, personaNotes: student.personaNotes, knowledgeLevel: student.knowledgeLevel },
    concepts: ctx.concepts.map((c) => ({ id: c.id, title: c.title, subtopics: c.subtopics.map((s) => s.title) })),
    materialIds: ctx.materialIds,
  });
}

export function latestBrief(studentId: string, db: Db = getDb()): StudentBriefRow | undefined {
  return db.select().from(studentBriefs).where(eq(studentBriefs.studentId, studentId)).orderBy(desc(studentBriefs.createdAt)).get();
}

export type BriefStatus = { studentId: string; status: "ready" | "stale" | "pending" | "failed" | "missing"; brief?: StudentBriefRow };

/** Current brief state for each seated student (ready / stale / pending / failed / missing). */
export function briefStatuses(classroomId: string, db: Db = getDb()): BriefStatus[] {
  const ctx = buildContext(classroomId, db);
  if (!ctx) return [];
  return listStudents(classroomId, db).map((s) => {
    const b = latestBrief(s.id, db);
    if (!b) return { studentId: s.id, status: "missing" };
    if (b.status === "pending") return { studentId: s.id, status: "pending", brief: b };
    if (b.inputsHash !== hashFor(s, ctx)) return { studentId: s.id, status: "stale", brief: b };
    return { studentId: s.id, status: b.status === "ready" ? "ready" : "failed", brief: b };
  });
}

async function generateBrief(student: Student, ctx: BriefContext, db: Db) {
  const hash = hashFor(student, ctx);
  const row = db
    .insert(studentBriefs)
    .values({ studentId: student.id, classroomId: student.classroomId, inputsHash: hash, status: "pending" })
    .returning()
    .get();
  try {
    const { output, model } = await runJob({
      job: "writeStudentBrief",
      tier: "strong",
      schema: StudentBriefSchema,
      instructions: BRIEF_INSTRUCTIONS,
      prompt: briefPrompt({
        classroomName: ctx.classroomName,
        student: { name: student.name, persona: student.persona, personaNotes: student.personaNotes, knowledgeLevel: student.knowledgeLevel },
        concepts: ctx.concepts.map((c) => ({ id: c.id, title: c.title, summary: c.summary, subtopics: c.subtopics.map((s) => s.title) })),
        excerpts: ctx.excerpts,
      }),
      timeoutMs: 120_000,
    });
    db.update(studentBriefs)
      .set({ brief: output, digest: output.digest.slice(0, 1200), model, status: "ready" })
      .where(eq(studentBriefs.id, row.id))
      .run();
  } catch (error) {
    console.error("[generateBrief]", error);
    db.update(studentBriefs).set({ status: "failed", error: "Couldn't write this brief." }).where(eq(studentBriefs.id, row.id)).run();
  }
  // Keep only the newest few briefs per student.
  const old = db.select({ id: studentBriefs.id }).from(studentBriefs).where(eq(studentBriefs.studentId, student.id)).orderBy(desc(studentBriefs.createdAt)).all().slice(3);
  if (old.length) db.delete(studentBriefs).where(inArray(studentBriefs.id, old.map((o) => o.id))).run();
}

/**
 * Generate missing or stale briefs for a classroom (at most 3 at a time).
 * Serialized per classroom so two callers don't duplicate work.
 */
export function ensureBriefs(classroomId: string, db: Db = getDb()): Promise<void> {
  return serialize(`briefs:${classroomId}`, async () => {
    const ctx = buildContext(classroomId, db);
    if (!ctx) return;
    const todo = listStudents(classroomId, db).filter((s) => {
      const b = latestBrief(s.id, db);
      return !b || b.status === "failed" || b.inputsHash !== hashFor(s, ctx);
    });
    for (let i = 0; i < todo.length; i += 3) {
      await Promise.all(todo.slice(i, i + 3).map((s) => generateBrief(s, ctx, db)));
    }
  });
}

/** Digest for live prompts, falling back to a minimal line when no brief exists. */
export function digestFor(student: Student, db: Db = getDb()): { briefId: string | null; digest: string } {
  const b = latestBrief(student.id, db);
  if (b?.status === "ready" && b.digest) return { briefId: b.id, digest: b.digest };
  return {
    briefId: null,
    digest: `You are ${student.name}, a ${student.persona} student at knowledge level ${student.knowledgeLevel}/100. ${student.personaNotes}`.trim(),
  };
}
