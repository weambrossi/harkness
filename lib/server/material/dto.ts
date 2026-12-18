import "server-only";
import type { Material } from "@/db/schema";
import type { ProgressLine } from "@/lib/material/notes";
import { progressOf } from "./progress";

export type MaterialDto = Pick<
  Material,
  "id" | "filename" | "kind" | "status" | "error" | "conceptsStatus" | "conceptsError" | "sizeBytes" | "charCount"
> & {
  subject: string | null;
  topicCount: number;
  /** Live log while the file is being read; null when nothing is running. */
  progress: ProgressLine[] | null;
};

export function toMaterialDto(m: Material): MaterialDto {
  return {
    id: m.id,
    filename: m.filename,
    kind: m.kind,
    status: m.status,
    error: m.error,
    conceptsStatus: m.conceptsStatus,
    conceptsError: m.conceptsError,
    sizeBytes: m.sizeBytes,
    charCount: m.charCount,
    subject: m.notes?.subject ?? null,
    topicCount: m.notes?.topics.length ?? 0,
    progress: progressOf(m.id),
  };
}
