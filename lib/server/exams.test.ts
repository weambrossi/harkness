import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { exams, learners, type Learner } from "@/db/schema";
import { createDb, setDbForTests } from "@/lib/server/db";
import { setCorpusForTests } from "@/lib/server/course/corpus";
import { answer, cleanRoadmap, endExam, ExamError, loadExam, priorPractice, startExam, writeReport } from "./exams";
import { saveItems } from "./learner";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }));

let db: ReturnType<typeof createDb>;
let learner: Learner;

beforeEach(() => {
  db = createDb(":memory:");
  setDbForTests(db);
  setCorpusForTests([
    { id: "c1", readingId: "plato-cave", label: "Sourcebook p. 1", text: "Prisoners in a cave see shadows of puppets on the wall." },
    { id: "l1", readingId: "locke", label: "Wootton p. 310", text: "The state of nature has a law of nature to govern it." },
  ]);
  const row = db.insert(learners).values({ name: "Sam" }).returning().get();
  saveItems(row.id, [
    { id: "i1", readingIds: ["plato-cave"], title: "Plato's cave", note: "Education as turning the soul" },
    { id: "i2", readingIds: ["locke"], title: "Locke on property", note: "" },
  ]);
  learner = db.select().from(learners).where(eq(learners.id, row.id)).get()!;
});

afterEach(() => {
  setDbForTests(null);
  setCorpusForTests(null);
});

describe("practice exam", () => {
  it("opens with an examiner question about the first item", async () => {
    const id = await startExam(learner, { itemIds: ["i1", "i2"], minutes: 30 });
    const bundle = loadExam(id, learner.id)!;
    expect(bundle.turns).toHaveLength(1);
    expect(bundle.turns[0]).toMatchObject({ role: "examiner", itemId: "i1" });
    expect(bundle.exam.items.map((i) => i.id)).toEqual(["i1", "i2"]);
  });

  it("records the answer and the examiner's reply, then writes a report", async () => {
    const id = await startExam(learner, { itemIds: ["i1"], minutes: 15 });
    const [mine, reply] = await answer(id, learner.id, "It asks whether the educated should go back down into the cave.");
    expect(mine).toMatchObject({ role: "student", itemId: "i1", seq: 1 });
    expect(reply).toMatchObject({ role: "examiner", seq: 2 });

    endExam(id, learner.id);
    await writeReport(id, learner.id);
    const done = loadExam(id, learner.id)!.exam;
    expect(done.status).toBe("reported");
    expect(done.report?.items[0].itemId).toBe("i1");
  });

  it("won't let another student read or answer someone's exam", async () => {
    const id = await startExam(learner, { itemIds: ["i1"], minutes: 15 });
    const other = db.insert(learners).values({ name: "Eve" }).returning().get();
    expect(loadExam(id, other.id)).toBeNull();
    await expect(answer(id, other.id, "hi")).rejects.toBeInstanceOf(ExamError);
  });

  it("rejects answers after the exam ends", async () => {
    const id = await startExam(learner, { itemIds: ["i1"], minutes: 15 });
    endExam(id, learner.id);
    await expect(answer(id, learner.id, "late")).rejects.toThrow(/ended/);
  });

  it("enforces the daily limit per student", async () => {
    process.env.MAX_EXAMS_PER_STUDENT_PER_DAY = "8";
    for (let i = 0; i < 8; i++) db.insert(exams).values({ learnerId: learner.id, minutes: 15, items: [], startedAt: new Date() }).run();
    await expect(startExam(learner, { itemIds: ["i1"], minutes: 15 })).rejects.toThrow(/daily limit/);
  });

  it("only practises the student's own items", async () => {
    await expect(startExam(learner, { itemIds: ["nope"], minutes: 15 })).rejects.toThrow(/at least one/);
  });
});

describe("cleanRoadmap", () => {
  it("keeps known items, trims, drops blanks and caps at 8 steps", () => {
    const items = [{ id: "i1", readingIds: [], title: "A", note: "" }];
    const out = cleanRoadmap(
      [
        { itemId: "i1", text: "  Use the return scene  ", done: false },
        { itemId: "nope", text: "Say what's at stake", done: true },
        { itemId: "i1", text: "   ", done: false },
        ...Array.from({ length: 10 }, (_, n) => ({ itemId: "i1", text: `step ${n}`, done: false })),
      ],
      items,
    );
    expect(out[0]).toEqual({ itemId: "i1", text: "Use the return scene", done: false });
    expect(out[1].itemId).toBe("general");
    expect(out).toHaveLength(8);
  });
});

describe("memory across practice sessions", () => {
  it("shows the next session what the last one found and carries the open roadmap over", async () => {
    const first = await startExam(learner, { itemIds: ["i1"], minutes: 15 });
    await answer(first, learner.id, "Shadows on a wall.");
    db.update(exams)
      .set({ roadmap: [{ itemId: "i1", text: "Use the return scene as evidence", done: false }, { itemId: "i1", text: "Describe the prisoners", done: true }] })
      .where(eq(exams.id, first))
      .run();
    endExam(first, learner.id);
    await writeReport(first, learner.id);

    // Later, a second session on the same item.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 60_000);
    const second = await startExam(learner, { itemIds: ["i1"], minutes: 15 });
    vi.useRealTimers();
    const exam = loadExam(second, learner.id)!.exam;

    expect(exam.roadmap).toEqual([{ itemId: "i1", text: "Use the return scene as evidence", done: false }]);
    const prior = priorPractice(exam);
    expect(prior).toContain("Last session");
    expect(prior).toContain("Plato's cave");
    expect(prior).toContain("Roadmap still open: Use the return scene as evidence");
    // The first session had nothing before it.
    expect(priorPractice(loadExam(first, learner.id)!.exam)).toBe("");
  });
});
