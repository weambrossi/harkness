import { describe, expect, it } from "vitest";
import { pickExcerpts } from "./excerpts";

const chunks = [
  { id: "c1", text: "Primary keys uniquely identify rows.", conceptIds: ["keys"] },
  { id: "c2", text: "Indexes speed up lookups with B-trees.", conceptIds: ["indexes"] },
  { id: "c3", text: "Normalization removes redundancy.", conceptIds: ["norm"] },
  { id: "c4", text: "x".repeat(500), conceptIds: ["keys"] },
];

describe("pickExcerpts", () => {
  it("guided: current concept chunks come first", () => {
    const out = pickExcerpts(chunks, { focusConceptIds: ["norm"], recentText: "indexes", budgetChars: 10_000 });
    expect(out[0].id).toBe("c3");
    expect(out.map((c) => c.id)).toContain("c2");
  });

  it("open: ranks by overlap with what the teacher said", () => {
    const out = pickExcerpts(chunks, { focusConceptIds: [], recentText: "so B-trees make lookups fast", budgetChars: 10_000 });
    expect(out[0].id).toBe("c2");
  });

  it("stays within the budget", () => {
    const out = pickExcerpts(chunks, { focusConceptIds: ["keys"], recentText: "", budgetChars: 100 });
    expect(out.reduce((n, c) => n + c.text.length, 0)).toBeLessThanOrEqual(100);
    expect(out.map((c) => c.id)).toEqual(["c1"]);
  });

  it("uses concept titles mentioned in the text", () => {
    const out = pickExcerpts(chunks, {
      focusConceptIds: [],
      recentText: "let's talk normalization",
      budgetChars: 60,
      conceptTitles: { norm: "Normalization" },
    });
    expect(out[0].id).toBe("c3");
  });
});
