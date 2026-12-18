import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { materialChunks, materials, type Material, type MaterialKind } from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";
import { deleteUpload, readUpload, saveUpload } from "@/lib/server/files";
import { estimateTokens, type DraftChunk } from "@/lib/material/chunk";
import { extensionOf, IMAGE_MIME } from "@/lib/material/fileKinds";
import { ExtractionError, parseByKind } from "./parsers";
import { transcribeImage } from "./image";

export async function createMaterial(
  input: { classroomId: string; filename: string; kind: MaterialKind; mimeType: string; bytes: Uint8Array },
  db: Db = getDb(),
): Promise<Material> {
  const id = createId();
  const ext = extensionOf(input.filename) || "bin";
  const storagePath = await saveUpload(input.classroomId, `${id}.${ext}`, input.bytes);
  return db
    .insert(materials)
    .values({
      id,
      classroomId: input.classroomId,
      filename: input.filename,
      kind: input.kind,
      mimeType: input.mimeType || IMAGE_MIME[ext] || "application/octet-stream",
      sizeBytes: input.bytes.byteLength,
      storagePath,
    })
    .returning()
    .get();
}

export function getMaterial(id: string, db: Db = getDb()) {
  return db.select().from(materials).where(eq(materials.id, id)).get();
}

export function listMaterials(classroomId: string, db: Db = getDb()) {
  return db.select().from(materials).where(eq(materials.classroomId, classroomId)).orderBy(asc(materials.createdAt)).all();
}

export function listChunks(materialId: string, db: Db = getDb()) {
  return db.select().from(materialChunks).where(eq(materialChunks.materialId, materialId)).orderBy(asc(materialChunks.ordinal)).all();
}

export function writeChunks(material: Pick<Material, "id" | "classroomId">, drafts: DraftChunk[], db: Db = getDb()) {
  db.transaction((tx) => {
    tx.delete(materialChunks).where(eq(materialChunks.materialId, material.id)).run();
    drafts.forEach((d, ordinal) => {
      tx.insert(materialChunks)
        .values({
          materialId: material.id,
          classroomId: material.classroomId,
          ordinal,
          locator: d.locator,
          text: d.text,
          tokenEstimate: estimateTokens(d.text),
        })
        .run();
    });
    tx.update(materials)
      .set({
        status: "extracted",
        // Notes cite chunk ids, so new chunks need new notes.
        notes: null,
        error: null,
        charCount: drafts.reduce((n, d) => n + d.text.length, 0),
      })
      .where(eq(materials.id, material.id))
      .run();
  });
}

/** Extract text from a stored material into chunks. Returns true on success. */
export async function extractMaterial(materialId: string, db: Db = getDb()): Promise<boolean> {
  const material = getMaterial(materialId, db);
  if (!material) return false;
  db.update(materials).set({ status: "extracting", error: null }).where(eq(materials.id, materialId)).run();

  try {
    const bytes = new Uint8Array(await readUpload(material.storagePath));
    const drafts =
      material.kind === "image"
        ? await transcribeImage({ bytes, mimeType: material.mimeType, filename: material.filename })
        : await parseByKind(material.kind, bytes);
    writeChunks(material, drafts, db);
    return true;
  } catch (error) {
    const message =
      error instanceof ExtractionError
        ? error.message
        : "Couldn't read this file. Try again, or re-save it and upload a fresh copy.";
    if (!(error instanceof ExtractionError)) console.error("[extractMaterial]", error);
    db.update(materials).set({ status: "failed", error: message }).where(eq(materials.id, materialId)).run();
    return false;
  }
}

export async function deleteMaterial(materialId: string, classroomId: string, db: Db = getDb()) {
  const material = db
    .select()
    .from(materials)
    .where(and(eq(materials.id, materialId), eq(materials.classroomId, classroomId)))
    .get();
  if (!material) return false;
  // Chunks and concept sources cascade.
  db.delete(materials).where(eq(materials.id, materialId)).run();
  await deleteUpload(material.storagePath);
  return true;
}
