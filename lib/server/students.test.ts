import { describe, expect, it } from "vitest";
import { createDb } from "./db";
import { createClassroom } from "./classrooms";
import {
  listPresets,
  listSavedStudents,
  listStudents,
  removeStudent,
  saveToLibrary,
  seatDefaultClass,
  seatStudent,
  updateStudent,
} from "./students";
import { briefStatuses, ensureBriefs } from "./briefs";
import { addConcept } from "./concepts/queries";
import { PRESETS } from "@/db/seed/presets";
import { StudentSettingsSchema } from "@/lib/students/types";

describe("presets", () => {
  it("seeds ~6 presets idempotently, covering every persona", () => {
    const db = createDb(":memory:");
    expect(listPresets(db)).toHaveLength(PRESETS.length);
    const personas = new Set(listPresets(db).map((p) => p.persona));
    expect(personas.size).toBe(5);
    for (const p of PRESETS) expect(() => StudentSettingsSchema.parse(p)).not.toThrow();
  });
});

describe("seating", () => {
  it("seats the default class of 4, copies settings, and keeps seats contiguous", () => {
    const db = createDb(":memory:");
    const c = createClassroom({ name: "Bio", color: "mint" }, db);
    seatDefaultClass(c.id, db);
    const seated = listStudents(c.id, db);
    expect(seated.map((s) => s.seatIndex)).toEqual([0, 1, 2, 3]);
    expect(seated[0].name).toBe("Ana");

    removeStudent(c.id, seated[1].id, db);
    expect(listStudents(c.id, db).map((s) => s.seatIndex)).toEqual([0, 1, 2]);
  });

  it("the same preset twice makes two independent students", () => {
    const db = createDb(":memory:");
    const c = createClassroom({ name: "Bio", color: "mint" }, db);
    const a = seatStudent(c.id, { source: "preset", sourceId: "preset_ben" }, db)!;
    const b = seatStudent(c.id, { source: "preset", sourceId: "preset_ben" }, db)!;
    updateStudent(c.id, a.id, { ...a, name: "Benny" }, db);
    expect(listStudents(c.id, db).find((s) => s.id === b.id)?.name).toBe("Ben");
    expect(listPresets(db).find((p) => p.id === "preset_ben")?.name).toBe("Ben");
  });

  it("saving to the library copies; editing the classroom copy doesn't change it", () => {
    const db = createDb(":memory:");
    const c = createClassroom({ name: "Bio", color: "mint" }, db);
    const s = seatStudent(c.id, {
      source: "custom",
      settings: { name: "Skeptical Sam", avatar: { style: "blob", variant: "bean" }, persona: "skeptic", personaNotes: "", knowledgeLevel: 10, voiceId: null },
    }, db)!;
    saveToLibrary(c.id, s.id, db);
    updateStudent(c.id, s.id, { ...s, name: "Sam 2" }, db);
    expect(listSavedStudents(db)[0].name).toBe("Skeptical Sam");
  });
});

describe("briefs (mock model)", () => {
  it("generates one brief per student and regenerates only the one whose level changed", async () => {
    const db = createDb(":memory:");
    const c = createClassroom({ name: "Bio", color: "mint" }, db);
    addConcept(c.id, "Photosynthesis", db);
    seatDefaultClass(c.id, db);
    await ensureBriefs(c.id, db);
    let statuses = briefStatuses(c.id, db);
    expect(statuses.every((s) => s.status === "ready")).toBe(true);
    const firstIds = statuses.map((s) => s.brief!.id);

    const [first] = listStudents(c.id, db);
    updateStudent(c.id, first.id, { ...first, knowledgeLevel: 95 }, db);
    statuses = briefStatuses(c.id, db);
    expect(statuses.map((s) => s.status)).toEqual(["stale", "ready", "ready", "ready"]);

    await ensureBriefs(c.id, db);
    statuses = briefStatuses(c.id, db);
    expect(statuses.every((s) => s.status === "ready")).toBe(true);
    expect(statuses[0].brief!.id).not.toBe(firstIds[0]);
    expect(statuses.slice(1).map((s) => s.brief!.id)).toEqual(firstIds.slice(1));
  });

  it("marks all briefs stale when the concept list changes", async () => {
    const db = createDb(":memory:");
    const c = createClassroom({ name: "Bio", color: "mint" }, db);
    seatDefaultClass(c.id, db);
    await ensureBriefs(c.id, db);
    addConcept(c.id, "Cell walls", db);
    expect(briefStatuses(c.id, db).every((s) => s.status === "stale")).toBe(true);
  });
});
