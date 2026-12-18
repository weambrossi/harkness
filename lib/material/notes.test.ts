import { describe, expect, it } from "vitest";
import { agentTopic, sourceLabel } from "./notes";

describe("sourceLabel", () => {
  it("collapses pages, slides and lines into short ranges", () => {
    expect(sourceLabel([{ page: 4 }, { page: 2 }, { page: 3 }, { page: 9 }, { page: 2 }])).toBe("p. 2–4, 9");
    expect(sourceLabel([{ slide: 5 }])).toBe("slide 5");
    expect(sourceLabel([{ lineStart: 1, lineEnd: 20 }, { lineStart: 21, lineEnd: 40 }])).toBe("lines 1–40");
    expect(sourceLabel([{}])).toBe("");
  });
});

describe("agentTopic", () => {
  it("turns facts into named attributes and drops empty code", () => {
    const t = agentTopic(
      {
        title: "Memory layout",
        sources: ["x"],
        summary: "s",
        keyPoints: ["k"],
        facts: [{ name: "Stack", detail: "8 MB limit" }],
        examples: [{ title: "e", explanation: "why", code: "" }],
        pitfalls: [],
      },
      [{ page: 2 }],
    );
    expect(t.facts).toEqual({ Stack: "8 MB limit" });
    expect(t.examples).toEqual([{ title: "e", explanation: "why" }]);
    expect(t.from).toBe("p. 2");
  });
});
