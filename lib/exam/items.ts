import { z } from "zod";
import { ITEM_COUNT, readingById, readingLabel } from "@/lib/course/syllabus";

/**
 * An exam item: one of the 8 things a student prepares for the oral final
 * ("Prepare 8 items from the semester"). Usually a reading, but it can be a
 * theme across several readings, or something of their own.
 */
export const ExamItemSchema = z.object({
  id: z.string().min(1).max(40),
  /** Readings the item draws on (syllabus ids). Empty = the student's own topic. */
  readingIds: z.array(z.string()).max(6),
  title: z.string().trim().min(1, "Give the item a name").max(140),
  /** The student's own angle / what they want to say (optional). */
  note: z.string().trim().max(1200).default(""),
});

export type ExamItem = z.infer<typeof ExamItemSchema>;

export const ExamItemsSchema = z
  .array(ExamItemSchema)
  .max(ITEM_COUNT, `The exam asks for ${ITEM_COUNT} items`)
  .refine((items) => new Set(items.map((i) => i.id)).size === items.length, "Duplicate item")
  .refine((items) => items.every((i) => i.readingIds.every((r) => readingById(r))), "Unknown reading");

/** A fresh item for a reading picked from the syllabus. */
export function itemForReading(readingId: string, id: string): ExamItem {
  const r = readingById(readingId);
  if (!r) throw new Error(`Unknown reading ${readingId}`);
  return { id, readingIds: [readingId], title: readingLabel(r), note: "" };
}

/** True if any of the item's readings isn't in the course folder (examiner has to rely on general knowledge). */
export function itemHasMissingText(item: ExamItem): boolean {
  return item.readingIds.some((id) => !readingById(id)?.available);
}

export const EXAM_LENGTHS = [15, 30, 45] as const;
export type ExamLength = (typeof EXAM_LENGTHS)[number];
