import { describe, expect, it } from "vitest";
import { conceptProgress, metricTrends, ratingFor } from "./strength";

describe("conceptProgress", () => {
  it("marks never-taught concepts as untaught, not weak", () => {
    expect(conceptProgress(["a"], [])).toEqual([{ conceptId: "a", rating: "untaught", score: null, sessions: 0 }]);
  });

  it("a concept taught badly three times is weak", () => {
    const rows = [1, 2, 3].map((t) => ({ conceptId: "a", sessionStartedAt: t, explainedScore: 30, questionsScore: 20 }));
    expect(conceptProgress(["a"], rows)[0]).toMatchObject({ rating: "weak", sessions: 3 });
  });

  it("weights recent sessions more", () => {
    const rows = [
      { conceptId: "a", sessionStartedAt: 1, explainedScore: 20, questionsScore: null },
      { conceptId: "a", sessionStartedAt: 2, explainedScore: 90, questionsScore: null },
    ];
    // (90*1 + 20*0.5) / 1.5 = 66.7
    expect(conceptProgress(["a"], rows)[0].score).toBe(67);
  });

  it("averages explanation and question scores within a session", () => {
    const rows = [{ conceptId: "a", sessionStartedAt: 1, explainedScore: 100, questionsScore: 40 }];
    expect(conceptProgress(["a"], rows)[0]).toMatchObject({ score: 70, rating: "strong" });
  });
});

describe("ratingFor", () => {
  it("uses the thresholds", () => {
    expect(ratingFor(70)).toBe("strong");
    expect(ratingFor(69)).toBe("okay");
    expect(ratingFor(45)).toBe("okay");
    expect(ratingFor(44)).toBe("weak");
  });
});

describe("metricTrends", () => {
  it("orders oldest first and skips null values", () => {
    const t = metricTrends(
      [
        { sessionId: "s2", at: 2, accuracy: 80, resolving: null },
        { sessionId: "s1", at: 1, accuracy: 60, resolving: 50 },
      ],
      ["accuracy", "resolving"],
    );
    expect(t.accuracy.map((p) => p.value)).toEqual([60, 80]);
    expect(t.resolving.map((p) => p.sessionId)).toEqual(["s1"]);
  });
});
