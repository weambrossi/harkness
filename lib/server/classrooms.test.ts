import { describe, expect, it } from "vitest";
import { createDb } from "./db";
import { createClassroom, deleteClassroom, findClassroomByName, getClassroom, listClassrooms, renameClassroom } from "./classrooms";

describe("classrooms", () => {
  it("creates, renames, lists, and deletes", async () => {
    const db = createDb(":memory:");
    const c = createClassroom({ name: "  Database Fundamentals ", color: "blue" }, db);
    expect(c.name).toBe("Database Fundamentals");

    renameClassroom(c.id, "Databases 101", db);
    expect(getClassroom(c.id, db)?.name).toBe("Databases 101");
    expect(listClassrooms(db)).toHaveLength(1);

    expect(await deleteClassroom(c.id, db)).toBe(true);
    expect(listClassrooms(db)).toHaveLength(0);
  });

  it("rejects empty names and colours that are neither palette names nor hex", () => {
    const db = createDb(":memory:");
    expect(() => createClassroom({ name: "   ", color: "blue" }, db)).toThrow();
    expect(() => createClassroom({ name: "Bio", color: "teal" }, db)).toThrow();
    expect(() => createClassroom({ name: "Bio", color: "#12345" }, db)).toThrow();
  });

  it("accepts custom hex colours and stores them lowercased", () => {
    const db = createDb(":memory:");
    expect(createClassroom({ name: "Bio", color: "#3A7BD5" }, db).color).toBe("#3a7bd5");
  });

  it("finds a classroom by name regardless of case and surrounding spaces", () => {
    const db = createDb(":memory:");
    const c = createClassroom({ name: "Period 2 Biology", color: "mint" }, db);
    expect(findClassroomByName("  period 2 BIOLOGY ", db)?.id).toBe(c.id);
    expect(findClassroomByName("Period 3 Biology", db)).toBeUndefined();
  });
});
