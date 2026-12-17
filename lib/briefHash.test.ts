import { describe, expect, it } from "vitest";
import { briefHash, type BriefInputs } from "./briefHash";

const base: BriefInputs = {
  student: { name: "Ana", persona: "curious", personaNotes: "", knowledgeLevel: 40 },
  concepts: [{ id: "k1", title: "Keys", subtopics: ["Primary"] }],
  materialIds: ["m1", "m2"],
};

describe("briefHash", () => {
  it("is stable", () => {
    expect(briefHash(base)).toBe(briefHash(structuredClone(base)));
  });

  it("changes with student settings, concepts, or material", () => {
    const h = briefHash(base);
    expect(briefHash({ ...base, student: { ...base.student, knowledgeLevel: 80 } })).not.toBe(h);
    expect(briefHash({ ...base, concepts: [{ id: "k1", title: "Keys!", subtopics: ["Primary"] }] })).not.toBe(h);
    expect(briefHash({ ...base, concepts: [{ id: "k1", title: "Keys", subtopics: ["Primary", "Foreign"] }] })).not.toBe(h);
    expect(briefHash({ ...base, materialIds: ["m1"] })).not.toBe(h);
  });

  it("ignores material order", () => {
    expect(briefHash({ ...base, materialIds: ["m2", "m1"] })).toBe(briefHash(base));
  });
});
