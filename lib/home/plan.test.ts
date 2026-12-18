import { describe, expect, test } from "vitest";
import { ratingFor } from "@/lib/scoring/strength";
import { planHome, type HomeClassroom, type HomeConcept } from "./plan";

/** A score, or null for a concept never taught. */
const concept = (id: string, score: number | null = null): HomeConcept => ({
  id,
  title: id,
  score,
  rating: score === null ? "untaught" : ratingFor(score),
  lastTaughtAt: score === null ? null : new Date(1),
});

const room = (id: string, concepts: HomeConcept[], rest: Partial<HomeClassroom> = {}): HomeClassroom => ({
  id,
  name: id,
  color: "mint",
  concepts,
  studentCount: 3,
  materialCount: 1,
  reading: false,
  lastSessionAt: null,
  live: null,
  ...rest,
});

const live = (at: number, ids: string[]) => ({
  id: `live-${at}`,
  startedAt: new Date(at),
  concept: ids[0] ? { id: ids[0], title: ids[0] } : null,
  conceptIds: ids,
});

const ids = (rows: { concept: HomeConcept }[]) => rows.map((r) => r.concept.id);

describe("up next", () => {
  test("a live session beats a more recent classroom", () => {
    const { upNext } = planHome([
      room("recent", [concept("r1")], { lastSessionAt: new Date(99) }),
      room("live", [concept("l1"), concept("l2")], { lastSessionAt: new Date(5), live: live(5, ["l2"]) }),
    ]);
    expect(upNext).toMatchObject({ kind: "live", classroom: { id: "live" }, position: { number: 2, total: 2 } });
  });

  test("the newest of two live sessions wins", () => {
    const { upNext } = planHome([
      room("a", [concept("a1")], { live: live(5, ["a1"]) }),
      room("b", [concept("b1")], { live: live(6, ["b1"]) }),
    ]);
    expect(upNext?.classroom.id).toBe("b");
  });

  test("an open live session, or one whose concept was deleted, has no position", () => {
    expect(planHome([room("a", [concept("a1")], { live: live(5, []) })]).upNext).toMatchObject({ kind: "live", position: null });
    expect(planHome([room("a", [concept("a1")], { live: live(5, ["gone"]) })]).upNext).toMatchObject({ position: null });
  });

  test("otherwise the most recently taught classroom's next concept", () => {
    const { upNext } = planHome([
      room("old", [concept("o1")], { lastSessionAt: new Date(1) }),
      room("new", [concept("n1", 80), concept("n2")], { lastSessionAt: new Date(2) }),
    ]);
    expect(upNext).toMatchObject({ kind: "teach", concept: { id: "n2" }, position: { number: 2, total: 2 } });
  });

  test("with no activity, the first classroom that can be taught", () => {
    const { upNext } = planHome([
      room("empty", []),
      room("nobody", [concept("x")], { studentCount: 0 }),
      room("ready", [concept("r1")]),
      room("later", [concept("z1")]),
    ]);
    expect(upNext).toMatchObject({ kind: "teach", classroom: { id: "ready" } });
  });

  test("skips the most recent classroom once its concepts are gone", () => {
    const { upNext } = planHome([
      room("cleared", [], { lastSessionAt: new Date(9) }),
      room("ready", [concept("r1")], { lastSessionAt: new Date(1) }),
    ]);
    expect(upNext?.classroom.id).toBe("ready");
  });
});

describe("nothing to teach yet", () => {
  test("no classrooms", () => expect(planHome([])).toEqual({ upNext: null, review: [], others: [] }));

  test.each([
    ["material", room("a", [], { materialCount: 0 })],
    ["reading", room("a", [], { reading: true })],
    ["concepts", room("a", [])],
    ["students", room("a", [concept("a1")], { studentCount: 0 })],
  ])("asks for %s", (need, classroom) => {
    expect(planHome([classroom])).toMatchObject({ upNext: { kind: "setup", need }, review: [], others: [] });
  });

  test("points at the classroom closest to ready", () => {
    const { upNext } = planHome([
      room("bare", [], { materialCount: 0 }),
      room("reading", [], { reading: true }),
      room("almost", [concept("a1")], { studentCount: 0 }),
    ]);
    expect(upNext?.classroom.id).toBe("almost");
  });
});

describe("review", () => {
  test("weak before okay, lowest score first, at most two, never strong", () => {
    const a = room("a", [concept("okay-low", 45), concept("weak-high", 40), concept("strong", 90), concept("new")]);
    const b = room("b", [concept("weak-low", 10), concept("b-new")]);
    expect(ids(planHome([a, b]).review)).toEqual(["weak-low", "weak-high"]);
  });

  test("fills up with okay concepts, lowest first", () => {
    const { review } = planHome([room("a", [concept("ok-60", 60), concept("ok-50", 50), concept("weak", 20), concept("new")])]);
    expect(review.map((r) => [r.concept.id, r.status])).toEqual([
      ["weak", "Weak"],
      ["ok-50", "Review"],
    ]);
  });

  test("leaves out the concept already up next", () => {
    const plan = planHome([room("a", [concept("a1", 20), concept("a2", 30)])]);
    expect(plan.upNext).toMatchObject({ concept: { id: "a1" } });
    expect(ids(plan.review)).toEqual(["a2"]);
  });

  test("leaves out concepts picked for the live session", () => {
    const { review } = planHome([room("a", [concept("a1", 20), concept("a2", 30)], { live: live(5, ["a1"]) })]);
    expect(ids(review)).toEqual(["a2"]);
  });
});

describe("teach something else", () => {
  test("next concepts of other classrooms, most recent first", () => {
    const { others } = planHome([
      room("a", [concept("a1"), concept("a2")], { lastSessionAt: new Date(9) }),
      room("b", [concept("b1")]),
      room("c", [concept("c1", 90), concept("c2")], { lastSessionAt: new Date(5) }),
      room("d", [concept("d1")]),
    ]);
    expect(others.map((o) => [o.concept.id, o.isNext])).toEqual([
      ["c2", true],
      ["b1", true],
    ]);
  });

  test("falls back to the untaught concepts that follow", () => {
    const { others } = planHome([room("a", [concept("a1", 90), concept("a2"), concept("a3"), concept("a4"), concept("a5")])]);
    expect(others.map((o) => [o.concept.id, o.isNext])).toEqual([
      ["a3", false],
      ["a4", false],
    ]);
  });

  test("ignores classrooms with no students and never repeats a review", () => {
    const plan = planHome([
      room("a", [concept("a1")], { lastSessionAt: new Date(9) }),
      room("b", [concept("b1", 20)]),
      room("c", [concept("c1")], { studentCount: 0 }),
    ]);
    expect(ids(plan.review)).toEqual(["b1"]);
    expect(plan.others).toEqual([]);
  });
});
