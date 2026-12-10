import { describe, expect, it } from "vitest";
import { EXAMINER_INSTRUCTIONS, examinerInstructions, examinerPrompt, type ExaminerPromptInput } from "./examiner";

const base: ExaminerPromptInput = {
  items: [{ id: "i1", readingIds: ["plato-cave"], title: "Plato's cave", note: "" }],
  discussedItemIds: ["i1"],
  currentItemId: "i1",
  time: { totalMin: 15, elapsedMin: 2, itemElapsedMin: 2, perItemMin: 15 },
  passages: [{ itemId: "i1", passages: [{ id: "p", readingId: "plato-cave", label: "Sourcebook p. 1", text: "Prisoners see shadows." }] }],
  transcript: [],
  timeUp: false,
};

describe("examinerPrompt", () => {
  it("puts the student's latest answer last, so the examiner responds to it", () => {
    const prompt = examinerPrompt({
      ...base,
      transcript: [
        { role: "examiner", itemId: "i1", text: "What's going on in that cave?" },
        { role: "student", itemId: "i1", text: "people see shadows then go outside and don't come back the same" },
      ],
    });
    expect(prompt.trimEnd()).toMatch(/THE STUDENT JUST SAID:\n"""\npeople see shadows then go outside and don't come back the same\n"""\nRespond to that specifically/);
  });

  it("asks for an opening on the first turn", () => {
    expect(examinerPrompt(base).trimEnd().endsWith("Open the exam.")).toBe(true);
  });

  it("rules out generic questions and lecturing", () => {
    expect(EXAMINER_INSTRUCTIONS).toContain("Never ask a generic question");
    expect(EXAMINER_INSTRUCTIONS).toContain("never repeat the same question");
    expect(EXAMINER_INSTRUCTIONS).toContain("You never lecture");
  });
});

describe("roadmap", () => {
  it("shows the current roadmap to the examiner in coach mode", () => {
    const prompt = examinerPrompt({ ...base, roadmap: [{ itemId: "i1", text: "Use the return scene as evidence", done: true }] });
    expect(prompt).toContain("CURRENT ROADMAP:\n- [x] (i1) Use the return scene as evidence");
  });

  it("leaves the roadmap out in exam mode", () => {
    expect(examinerPrompt(base)).not.toContain("CURRENT ROADMAP");
  });

  it("asks for short coaching", () => {
    expect(examinerInstructions("coach")).toContain("at most 2 short sentences");
  });
});
