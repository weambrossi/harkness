import { describe, expect, it } from "vitest";
import { createDb } from "@/lib/server/db";
import { createClassroom } from "@/lib/server/classrooms";
import { materials } from "@/db/schema";
import { writeChunks } from "@/lib/server/material/service";
import { fitToBudget } from "@/lib/material/chunk";
import { refreshConcepts } from "./pipeline";
import { agentExcerpts } from "@/lib/server/material/notes";
import { getMaterial } from "@/lib/server/material/service";
import { deleteConcept, listConcepts, moveConcept, updateConcept, existingForMerge } from "./queries";

function addMaterial(db: ReturnType<typeof createDb>, classroomId: string, name: string, texts: string[]) {
  const m = db
    .insert(materials)
    .values({ classroomId, filename: name, kind: "pdf", mimeType: "application/pdf", sizeBytes: 1, storagePath: "x" })
    .returning()
    .get();
  writeChunks(m, texts.map((t, i) => ({ locator: { page: i + 1 }, text: t })), db);
  return m;
}

describe("refreshConcepts (mock model)", () => {
  it("first run extracts concepts with sources; a later upload merges without losing edits", async () => {
    const db = createDb(":memory:");
    const c = createClassroom({ name: "Databases", color: "blue" }, db);
    const one = addMaterial(db, c.id, "one.pdf", ["Primary keys", "Foreign keys", "Joins", "Indexes", "Normal forms"]);

    await refreshConcepts(c.id, db);
    const first = listConcepts(c.id, db);
    expect(first.length).toBeGreaterThanOrEqual(5);
    expect(first.every((k) => k.subtopics.length >= 1)).toBe(true);
    expect(first.every((k) => k.sourceChunkIds.length >= 1)).toBe(true);

    // The file is stored as structured notes, and agents read those instead of the raw text.
    const notes = getMaterial(one.id, db)!.notes!;
    expect(notes.topics.every((t) => t.sources.length > 0 && t.sources.every((id) => !/^c\d+$/.test(id)))).toBe(true);
    const [excerpt] = agentExcerpts([notes.topics[0].sources[0]], db);
    expect(JSON.parse(excerpt.text)).toMatchObject({ topic: notes.topics[0].title, from: "p. 1" });

    // Teacher edits: rename, delete, reorder.
    updateConcept(c.id, first[0].id, { title: "My renamed concept" }, db);
    deleteConcept(c.id, first[1].id, db);
    moveConcept(c.id, first[4].id, 0, db);
    const beforeMerge = listConcepts(c.id, db).map((k) => k.title);

    addMaterial(db, c.id, "two.pdf", ["Transactions and ACID"]);
    await refreshConcepts(c.id, db);
    const after = listConcepts(c.id, db);

    expect(after.slice(0, beforeMerge.length).map((k) => k.title)).toEqual(beforeMerge);
    expect(after.length).toBe(beforeMerge.length + 1);
    expect(after.at(-1)!.isNew).toBe(true);
    expect(after.some((k) => k.title === first[1].title)).toBe(false);
    expect(existingForMerge(c.id, db).find((k) => k.id === first[1].id)?.deleted).toBe(true);
  });
});

describe("fitToBudget", () => {
  it("keeps everything under budget and samples evenly over it", () => {
    const chunks = Array.from({ length: 100 }, (_, i) => ({ i, tokenEstimate: 100 }));
    expect(fitToBudget(chunks, 100_000)).toHaveLength(100);
    const sampled = fitToBudget(chunks, 2_500);
    expect(sampled.length).toBeGreaterThanOrEqual(24);
    expect(sampled.length).toBeLessThanOrEqual(26);
    expect(sampled.at(-1)!.i).toBeGreaterThan(90);
  });
});
