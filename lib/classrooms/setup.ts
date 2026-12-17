/** Setup checklist shown on a new classroom (see components/classrooms/setup-checklist.tsx). */

export function setupHiddenCookie(classroomId: string) {
  return `harkness-setup-hidden-${classroomId}`;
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
