import { describe, expect, it } from "vitest";
import { EXAMINER_INSTRUCTIONS, examinerPrompt, type ExaminerPromptInput } from "./examiner";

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
