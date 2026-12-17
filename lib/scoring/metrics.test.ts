import { describe, expect, it } from "vitest";
import { WEIGHTS, coverageScore, overallScore, resolvingScore } from "./metrics";

describe("weights", () => {
  it("match SPEC §5 and sum to 1", () => {
    expect(WEIGHTS).toEqual({ accuracy: 0.3, coverage: 0.25, resolving: 0.3, clarity: 0.15 });
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
});

describe("coverageScore", () => {
  const scope = [
    { conceptId: "supply", subtopicIds: ["curves", "equilibrium", "elasticity"] },
    { conceptId: "money", subtopicIds: ["inflation"] },
  ];

  it("guided: counts every subtopic of the chosen concepts", () => {
    const items = [
      { conceptId: "supply", subtopicId: "curves", explained: 1 as const },
      { conceptId: "supply", subtopicId: "equilibrium", explained: 1 as const },
    ];
    // 2 of 4 subtopics fully explained.
    expect(coverageScore("guided", scope, items, [])).toBe(50);
  });

  it("open: supply and demand without elasticity loses coverage; untouched concepts don't count (SPEC example)", () => {
    const items = [
      { conceptId: "supply", subtopicId: "curves", explained: 1 as const },
      { conceptId: "supply", subtopicId: "equilibrium", explained: 1 as const },
      { conceptId: "supply", subtopicId: "elasticity", explained: 0 as const },
    ];
    expect(coverageScore("open", scope, items, ["supply"])).toBe(67);
  });

  it("partial explanations count half", () => {
    const items = [{ conceptId: "money", subtopicId: "inflation", explained: 0.5 as const }];
    expect(coverageScore("open", scope, items, ["money"])).toBe(50);
  });

  it("a concept with no subtopics is rated as a whole", () => {
    expect(coverageScore("guided", [{ conceptId: "k", subtopicIds: [] }], [{ conceptId: "k", subtopicId: "k", explained: 1 }], [])).toBe(100);
  });

  it("open mode with nothing touched scores 0", () => {
    expect(coverageScore("open", scope, [], [])).toBe(0);
  });
});

describe("resolvingScore", () => {
  it("averages asked questions", () => {
    expect(resolvingScore([{ score: 80 }, { score: 40 }], 0)).toBe(60);
  });

  it("counts each ignored hand as half an unresolved question", () => {
    // (80 + 40) / (2 + 0.5 * 2) = 40
    expect(resolvingScore([{ score: 80 }, { score: 40 }], 2)).toBe(40);
  });
  it("is 0 when hands went up but none were answered", () => {
    expect(resolvingScore([], 2)).toBe(0);
  });
  it("is null when no hand ever went up", () => {
    expect(resolvingScore([], 0)).toBeNull();
  });
});

describe("overallScore", () => {
  it("weights the metrics", () => {
    expect(overallScore({ accuracy: 100, coverage: 0, resolving: 100, clarity: 0 })).toBe(60);
  });
  it("reweights when a metric is null", () => {
    expect(overallScore({ accuracy: 80, coverage: 80, resolving: null, clarity: 80 })).toBe(80);
  });
});
