import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb } from "./db";
import { classrooms } from "@/db/schema";

describe("database", () => {
  it("migrates an in-memory db and round-trips a classroom", () => {
    const db = createDb(":memory:");
    const [created] = db
      .insert(classrooms)
      .values({ name: "Database Fundamentals", color: "blue" })
      .returning()
      .all();

    expect(created.id).toBeTruthy();
    const found = db.select().from(classrooms).where(eq(classrooms.id, created.id)).get();
    expect(found?.name).toBe("Database Fundamentals");
    expect(found?.color).toBe("blue");
    expect(found?.createdAt).toBeInstanceOf(Date);
  });
});
