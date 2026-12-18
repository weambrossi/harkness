import type { Material } from "@/db/schema";

/** Setup checklist shown on a new classroom (see components/classrooms/setup-checklist.tsx). */

export function setupHiddenCookie(classroomId: string) {
  return `harkness-setup-hidden-${classroomId}`;
}

/** True while any file is still being read or turned into concepts. */
export function isReadingMaterial(materials: Pick<Material, "status" | "conceptsStatus">[]): boolean {
  return materials.some(
    (m) =>
      m.status === "uploaded" ||
      m.status === "extracting" ||
      m.conceptsStatus === "running" ||
      (m.status === "extracted" && m.conceptsStatus === "pending"),
  );
}

export type SetupStep = { key: "create" | "material" | "students"; done: boolean };

/** The classroom itself always exists; material and students are independent. */
export function setupSteps(counts: { materials: number; students: number }): SetupStep[] {
  return [
    { key: "create", done: true },
    { key: "material", done: counts.materials > 0 },
    { key: "students", done: counts.students > 0 },
  ];
}
