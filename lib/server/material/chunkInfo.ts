import "server-only";
import { eq, inArray } from "drizzle-orm";
import { materialChunks, materials } from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";
import type { Locator } from "@/lib/material/types";

export type ChunkRef = { chunkId: string; materialId: string; materialName: string; locator: Locator };

/** Where each chunk lives, for "see in material" links. Missing chunks are simply absent. */
export function chunkRefs(chunkIds: string[], db: Db = getDb()): Map<string, ChunkRef> {
  const unique = [...new Set(chunkIds)];
  if (!unique.length) return new Map();
  const rows = db
    .select({
      chunkId: materialChunks.id,
      materialId: materialChunks.materialId,
      locator: materialChunks.locator,
      materialName: materials.filename,
    })
    .from(materialChunks)
    .innerJoin(materials, eq(materials.id, materialChunks.materialId))
    .where(inArray(materialChunks.id, unique))
    .all();
  return new Map(rows.map((r) => [r.chunkId, r]));
}

export function sourceHref(classroomId: string, ref: Pick<ChunkRef, "materialId" | "chunkId">) {
  return `/classrooms/${classroomId}/material/${ref.materialId}?chunk=${ref.chunkId}#c-${ref.chunkId}`;
}
