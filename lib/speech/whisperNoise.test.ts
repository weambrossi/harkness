import { describe, expect, it } from "vitest";
import { cleanTranscript } from "./whisperNoise";

describe("cleanTranscript", () => {
  it("keeps real speech, tidying whitespace", () => {
    expect(cleanTranscript("  Photosynthesis   makes glucose. ")).toBe("Photosynthesis makes glucose.");
  });
  it("drops silence hallucinations and empty clips", () => {
    expect(cleanTranscript(" Thank you.")).toBe("");
    expect(cleanTranscript("Thanks for watching!")).toBe("");
    expect(cleanTranscript(" ... ")).toBe("");
  });
  it("keeps a phantom phrase inside a real sentence", () => {
    expect(cleanTranscript("Thank you, Sam, good question.")).toBe("Thank you, Sam, good question.");
  });
  it("keeps short commands the classroom listens for", () => {
    expect(cleanTranscript("Yes.")).toBe("Yes.");
    expect(cleanTranscript("No")).toBe("No");
  });
});
