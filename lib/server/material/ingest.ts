import "server-only";
import { background, serialize } from "@/lib/server/queue";
import { refreshConcepts } from "@/lib/server/concepts/pipeline";
import { extractMaterial } from "./service";

/**
 * After upload (or retry): extract text, then refresh the concept list.
 * Runs in the background; per-classroom serialization keeps concept merges in order.
 */
export function ingestInBackground(materialId: string, classroomId: string) {
  background("ingest", async () => {
    const ok = await extractMaterial(materialId);
    if (ok) await serialize(`concepts:${classroomId}`, () => refreshConcepts(classroomId));
  });
}
