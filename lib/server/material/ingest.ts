import "server-only";
import { background, serialize } from "@/lib/server/queue";
import { refreshConcepts } from "@/lib/server/concepts/pipeline";
import { endProgress, logProgress, startProgress } from "./progress";
import { extractMaterial } from "./service";

/**
 * After upload (or retry): extract text, then refresh the concept list.
 * Runs in the background; per-classroom serialization keeps concept merges in order.
 */
export function ingestInBackground(materialId: string, classroomId: string) {
  background("ingest", async () => {
    startProgress(materialId);
    logProgress(materialId, { key: "open", text: "Opening the file", done: false });
    const ok = await extractMaterial(materialId);
    logProgress(materialId, { key: "open", text: "Opened the file", done: true });
    if (!ok) return endProgress(materialId);
    await serialize(`concepts:${classroomId}`, () => refreshConcepts(classroomId));
  });
}
