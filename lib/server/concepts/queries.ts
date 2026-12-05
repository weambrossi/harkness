import "server-only";
import { and, asc, eq, inArray, isNull, max } from "drizzle-orm";
import { conceptSources, concepts, subtopics } from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";
import type { ExistingConcept, MergePlan } from "@/lib/concepts/merge";

export type ConceptWithSubtopics = {
  id: string;
  title: string;
  summary: string;
  position: number;
  origin: "ai" | "teacher";
  edited: boolean;
  isNew: boolean;
  subtopics: { id: string; title: string; summary: string; position: number }[];
  sourceChunkIds: string[];
};

/** Live (not deleted) concepts in the Teacher's order, with live subtopics and sources. */
export function listConcepts(classroomId: string, db: Db = getDb()): ConceptWithSubtopics[] {
  const rows = db
    .select()
    .from(concepts)
    .where(and(eq(concepts.classroomId, classroomId), isNull(concepts.deletedAt)))
    .orderBy(asc(concepts.position))
    .all();
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const subs = db
    .select()
    .from(subtopics)
    .where(and(inArray(subtopics.conceptId, ids), isNull(subtopics.deletedAt)))
    .orderBy(asc(subtopics.position))
    .all();
  const sources = db.select().from(conceptSources).where(inArray(conceptSources.conceptId, ids)).all();

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    summary: r.summary,
    position: r.position,
    origin: r.origin,
    edited: r.edited,
    isNew: r.isNew,
    subtopics: subs
      .filter((s) => s.conceptId === r.id)
      .map((s) => ({ id: s.id, title: s.title, summary: s.summary, position: s.position })),
    sourceChunkIds: [...new Set(sources.filter((s) => s.conceptId === r.id).map((s) => s.chunkId))],
  }));
}

/** Everything including tombstones, for merging. */
export function existingForMerge(classroomId: string, db: Db = getDb()): ExistingConcept[] {
  const rows = db.select().from(concepts).where(eq(concepts.classroomId, classroomId)).all();
  if (!rows.length) return [];
  const subs = db.select().from(subtopics).where(inArray(subtopics.conceptId, rows.map((r) => r.id))).all();
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    position: r.position,
    deleted: r.deletedAt != null,
    subtopics: subs
      .filter((s) => s.conceptId === r.id)
      .map((s) => ({ id: s.id, title: s.title, position: s.position, deleted: s.deletedAt != null })),
  }));
}

export function countAllConcepts(classroomId: string, db: Db = getDb()): number {
  return db.select({ id: concepts.id }).from(concepts).where(eq(concepts.classroomId, classroomId)).all().length;
}

export function applyMergePlan(classroomId: string, plan: MergePlan, opts: { markNew: boolean }, db: Db = getDb()) {
  db.transaction((tx) => {
    for (const c of plan.concepts) {
      const row = tx
        .insert(concepts)
        .values({
          classroomId,
          title: c.title,
          summary: c.summary,
          position: c.position,
          origin: "ai",
          isNew: opts.markNew,
        })
        .returning({ id: concepts.id })
        .get();
      for (const chunkId of c.sourceChunkIds) {
        tx.insert(conceptSources).values({ conceptId: row.id, chunkId }).onConflictDoNothing().run();
      }
      for (const s of c.subtopics) {
        const sub = tx
          .insert(subtopics)
          .values({ conceptId: row.id, title: s.title, summary: s.summary, position: s.position, origin: "ai" })
          .returning({ id: subtopics.id })
          .get();
        for (const chunkId of s.sourceChunkIds) {
          tx.insert(conceptSources).values({ conceptId: row.id, subtopicId: sub.id, chunkId }).onConflictDoNothing().run();
        }
      }
    }
    for (const s of plan.subtopics) {
      const sub = tx
        .insert(subtopics)
        .values({ conceptId: s.conceptId, title: s.title, summary: s.summary, position: s.position, origin: "ai" })
        .returning({ id: subtopics.id })
        .get();
      for (const chunkId of s.sourceChunkIds) {
        tx.insert(conceptSources).values({ conceptId: s.conceptId, subtopicId: sub.id, chunkId }).onConflictDoNothing().run();
      }
    }
    for (const src of plan.sources) {
      for (const chunkId of src.chunkIds) {
        tx.insert(conceptSources)
          .values({ conceptId: src.conceptId, subtopicId: src.subtopicId ?? "", chunkId })
          .onConflictDoNothing()
          .run();
      }
    }
  });
}

/* ───────────── Teacher edits ───────────── */

function nextConceptPosition(classroomId: string, db: Db) {
  const row = db.select({ m: max(concepts.position) }).from(concepts).where(eq(concepts.classroomId, classroomId)).get();
  return (row?.m ?? -1) + 1;
}

export function addConcept(classroomId: string, title: string, db: Db = getDb()) {
  return db
    .insert(concepts)
    .values({ classroomId, title: title.trim(), position: nextConceptPosition(classroomId, db), origin: "teacher", edited: true })
    .returning()
    .get();
}

function ownedConcept(classroomId: string, conceptId: string, db: Db) {
  return db
    .select()
    .from(concepts)
    .where(and(eq(concepts.id, conceptId), eq(concepts.classroomId, classroomId)))
    .get();
}

export function updateConcept(
  classroomId: string,
  conceptId: string,
  patch: { title?: string; summary?: string },
  db: Db = getDb(),
) {
  if (!ownedConcept(classroomId, conceptId, db)) return false;
  db.update(concepts)
    .set({
      ...(patch.title != null ? { title: patch.title.trim() } : {}),
      ...(patch.summary != null ? { summary: patch.summary.trim() } : {}),
      edited: true,
    })
    .where(eq(concepts.id, conceptId))
    .run();
  return true;
}

/** Soft delete: the tombstone stops a later merge from bringing it back. */
export function deleteConcept(classroomId: string, conceptId: string, db: Db = getDb()) {
  if (!ownedConcept(classroomId, conceptId, db)) return false;
  db.update(concepts).set({ deletedAt: new Date() }).where(eq(concepts.id, conceptId)).run();
  normalisePositions(classroomId, db);
  return true;
}

/** Moves one live concept to a new index among live concepts; positions stay contiguous. */
export function moveConcept(classroomId: string, conceptId: string, toIndex: number, db: Db = getDb()) {
  const live = db
    .select({ id: concepts.id })
    .from(concepts)
    .where(and(eq(concepts.classroomId, classroomId), isNull(concepts.deletedAt)))
    .orderBy(asc(concepts.position))
    .all()
    .map((r) => r.id);
  const from = live.indexOf(conceptId);
  if (from === -1) return false;
  live.splice(from, 1);
  live.splice(Math.max(0, Math.min(toIndex, live.length)), 0, conceptId);
  db.transaction((tx) => {
    live.forEach((id, i) => tx.update(concepts).set({ position: i }).where(eq(concepts.id, id)).run());
  });
  return true;
}

/** Re-number live concepts 0..n-1 (deleted ones keep their old positions; they're hidden). */
export function normalisePositions(classroomId: string, db: Db = getDb()) {
  const live = db
    .select({ id: concepts.id })
    .from(concepts)
    .where(and(eq(concepts.classroomId, classroomId), isNull(concepts.deletedAt)))
    .orderBy(asc(concepts.position))
    .all();
  db.transaction((tx) => {
    live.forEach((r, i) => tx.update(concepts).set({ position: i }).where(eq(concepts.id, r.id)).run());
  });
}

export function addSubtopic(classroomId: string, conceptId: string, title: string, db: Db = getDb()) {
  if (!ownedConcept(classroomId, conceptId, db)) return null;
  const row = db.select({ m: max(subtopics.position) }).from(subtopics).where(eq(subtopics.conceptId, conceptId)).get();
  return db
    .insert(subtopics)
    .values({ conceptId, title: title.trim(), position: (row?.m ?? -1) + 1, origin: "teacher", edited: true })
    .returning()
    .get();
}

function ownedSubtopic(classroomId: string, subtopicId: string, db: Db) {
  const sub = db.select().from(subtopics).where(eq(subtopics.id, subtopicId)).get();
  if (!sub || !ownedConcept(classroomId, sub.conceptId, db)) return null;
  return sub;
}

export function renameSubtopic(classroomId: string, subtopicId: string, title: string, db: Db = getDb()) {
  if (!ownedSubtopic(classroomId, subtopicId, db)) return false;
  db.update(subtopics).set({ title: title.trim(), edited: true }).where(eq(subtopics.id, subtopicId)).run();
  return true;
}

export function deleteSubtopic(classroomId: string, subtopicId: string, db: Db = getDb()) {
  if (!ownedSubtopic(classroomId, subtopicId, db)) return false;
  db.update(subtopics).set({ deletedAt: new Date() }).where(eq(subtopics.id, subtopicId)).run();
  return true;
}

export function markConceptsSeen(classroomId: string, db: Db = getDb()) {
  db.update(concepts).set({ isNew: false }).where(and(eq(concepts.classroomId, classroomId), eq(concepts.isNew, true))).run();
}
