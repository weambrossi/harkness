import "server-only";
import { eq } from "drizzle-orm";
import { materials, type Material } from "@/db/schema";
import { getDb } from "@/lib/server/db";
import { background, serialize } from "@/lib/server/queue";
import { refreshConcepts } from "@/lib/server/concepts/pipeline";
import { endProgress, logProgress, startProgress } from "./progress";
import { extractMaterial } from "./service";

/**
 * After upload (or retry): extract text, then refresh the concept list.
 * Runs in the background; per-classroom serialization keeps concept merges in order.
 */
/**
 * Try a failed file again from the step that failed. Text and notes that were
 * already saved are kept, so a long file isn't read (and paid for) twice.
 */
export function retryInBackground(material: Pick<Material, "id" | "classroomId" | "status">) {
  if (material.status !== "extracted") return ingestInBackground(material.id, material.classroomId);
  startProgress(material.id);
  getDb().update(materials).set({ conceptsStatus: "pending", conceptsError: null }).where(eq(materials.id, material.id)).run();
  background("retry", () => serialize(`concepts:${material.classroomId}`, () => refreshConcepts(material.classroomId)));
}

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
