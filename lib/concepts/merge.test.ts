import { describe, expect, it } from "vitest";
import { normaliseTitle, planFirstRun, planMerge, type ExistingConcept, type MergeProposal } from "./merge";

const valid = new Set(["c1", "c2", "c3"]);
const empty: MergeProposal = { newConcepts: [], newSubtopics: [], extraSources: [] };
const proposed = (title: string, subtopics: string[] = [], src: string[] = ["c1"]) => ({
  title,
  summary: `${title} summary`,
  sourceChunkIds: src,
  subtopics: subtopics.map((s) => ({ title: s, summary: "", sourceChunkIds: ["c2"] })),
});

const existing: ExistingConcept[] = [
  { id: "k1", title: "Primary Keys", position: 0, deleted: false, subtopics: [{ id: "s1", title: "Uniqueness", position: 0, deleted: false }] },
  { id: "k2", title: "Normalization", position: 1, deleted: false, subtopics: [] },
  { id: "k3", title: "Stored procedures", position: 2, deleted: true, subtopics: [] },
];

describe("normaliseTitle", () => {
  it("ignores case, punctuation, articles, plurals, and whitespace", () => {
    expect(normaliseTitle("The Primary Keys!")).toBe(normaliseTitle("primary key"));
    expect(normaliseTitle("  Foreign   keys ")).toBe("foreign key");
    expect(normaliseTitle("Class")).toBe("class");
  });
});

describe("planMerge", () => {
  it("dedupes against existing titles (case, whitespace, plural)", () => {
    const plan = planMerge(existing, { ...empty, newConcepts: [proposed("primary key"), proposed("Indexes")] }, valid);
    expect(plan.concepts.map((c) => c.title)).toEqual(["Indexes"]);
  });

  it("never revives a concept the Teacher deleted", () => {
    const plan = planMerge(existing, { ...empty, newConcepts: [proposed("Stored Procedures")] }, valid);
    expect(plan.concepts).toHaveLength(0);
  });

  it("appends new concepts after the last position, keeping contiguous order", () => {
    const plan = planMerge(existing, { ...empty, newConcepts: [proposed("Indexes"), proposed("Joins")] }, valid);
    expect(plan.concepts.map((c) => c.position)).toEqual([3, 4]);
  });

  it("dedupes within the proposals themselves", () => {
    const plan = planMerge(existing, { ...empty, newConcepts: [proposed("Joins"), proposed("joins")] }, valid);
    expect(plan.concepts).toHaveLength(1);
  });

  it("adds new subtopics to existing live concepts (edited or not) but not deleted ones", () => {
    const plan = planMerge(
      existing,
      {
        ...empty,
        newSubtopics: [
          { conceptId: "k1", title: "Composite keys", summary: "", sourceChunkIds: ["c3"] },
          { conceptId: "k1", title: "uniqueness", summary: "", sourceChunkIds: [] },
          { conceptId: "k3", title: "Parameters", summary: "", sourceChunkIds: [] },
          { conceptId: "nope", title: "Ghost", summary: "", sourceChunkIds: [] },
        ],
      },
      valid,
    );
    expect(plan.subtopics).toEqual([
      { conceptId: "k1", title: "Composite keys", summary: "", position: 1, sourceChunkIds: ["c3"] },
    ]);
  });

  it("drops unknown chunk ids", () => {
    const plan = planMerge(existing, { ...empty, newConcepts: [proposed("Joins", [], ["c1", "zzz", "c1"])] }, valid);
    expect(plan.concepts[0].sourceChunkIds).toEqual(["c1"]);
  });

  it("is idempotent: applying the same proposals after they landed adds nothing", () => {
    const proposal = { ...empty, newConcepts: [proposed("Indexes", ["B-trees"])] };
    const first = planMerge(existing, proposal, valid);
    const after: ExistingConcept[] = [
      ...existing,
      ...first.concepts.map((c, i) => ({
        id: `new${i}`,
        title: c.title,
        position: c.position,
        deleted: false,
        subtopics: c.subtopics.map((s, j) => ({ id: `ns${j}`, title: s.title, position: s.position, deleted: false })),
      })),
    ];
    expect(planMerge(after, proposal, valid).concepts).toHaveLength(0);
  });

  it("maps extra sources to a live subtopic by title", () => {
    const plan = planMerge(existing, { ...empty, extraSources: [{ conceptId: "k1", subtopicTitle: "Uniqueness", chunkIds: ["c2"] }] }, valid);
    expect(plan.sources).toEqual([{ conceptId: "k1", subtopicId: "s1", chunkIds: ["c2"] }]);
  });
});

describe("planFirstRun", () => {
  it("keeps model order and dedupes subtopics", () => {
    const plan = planFirstRun([proposed("Alpha", ["x", "X", "y"]), proposed("Beta")], valid);
    expect(plan.concepts.map((c) => c.title)).toEqual(["Alpha", "Beta"]);
    expect(plan.concepts[0].subtopics.map((s) => s.title)).toEqual(["x", "y"]);
  });
});
