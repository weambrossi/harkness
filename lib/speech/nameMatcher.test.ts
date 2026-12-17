import { describe, expect, it } from "vitest";
import { isEndCommand, isNo, isYes, matchCalledName, isNextConceptCommand, isDeferCommand } from "./nameMatcher";

const raised = [
  { id: "ben", name: "Ben" },
  { id: "cleo", name: "Cleo" },
];

describe("matchCalledName", () => {
  it.each([
    ["Ben", "ben"],
    ["Ben, go ahead.", "ben"],
    ["yes, Cleo?", "cleo"],
    ["go ahead Cleo", "cleo"],
    ["BEN!", "ben"],
    ["okay Clio", "cleo"],
  ])("%s → %s", (text, id) => {
    expect(matchCalledName(text, raised)).toBe(id);
  });

  it("ignores names in the middle of normal teaching", () => {
    expect(matchCalledName("so as Ben Franklin said, electricity is fun and keys matter", raised)).toBeNull();
  });

  it("ignores long utterances even if they start with a name", () => {
    expect(matchCalledName("Ben this is a very long sentence about primary keys and rows", raised)).toBeNull();
  });

  it("only matches students whose hand is up", () => {
    expect(matchCalledName("Ana, go ahead", raised)).toBeNull();
  });

  it("doesn't fuzz short names (Ben ≠ Ken)", () => {
    expect(matchCalledName("Ken, go ahead", raised)).toBeNull();
  });

  it("prefers the exact name when two raised names are close", () => {
    const two = [
      { id: "cleo", name: "Cleo" },
      { id: "clea", name: "Clea" },
    ];
    expect(matchCalledName("Cleo go ahead", two)).toBe("cleo");
    expect(matchCalledName("Clea go ahead", two)).toBe("clea");
    // "Cle" is one letter off from both: too ambiguous to call anyone.
    expect(matchCalledName("Cle go ahead", two)).toBeNull();
  });
});

describe("voice commands", () => {
  it("recognizes ending the session", () => {
    expect(isEndCommand("End the session")).toBe(true);
    expect(isEndCommand("okay let's end the class")).toBe(true);
    expect(isEndCommand("the session ended when the war ended")).toBe(false);
  });
  it("yes / no", () => {
    expect(isYes("Yes please")).toBe(true);
    expect(isNo("no, keep going")).toBe(true);
    expect(isYes("no")).toBe(false);
  });
});

describe("concept and parking commands", () => {
  it("recognises moving on", () => {
    for (const t of ["Next concept", "okay let's move on", "next topic please", "let's go to the next one"]) expect(isNextConceptCommand(t)).toBe(true);
    expect(isNextConceptCommand("the next concept is about indexes")).toBe(false);
  });
  it("recognises parking a question", () => {
    for (const t of ["Let's come back to that", "good question, we'll get back to that later", "I'll come back to it"]) expect(isDeferCommand(t)).toBe(true);
    expect(isDeferCommand("come back to that idea of a key, it is unique")).toBe(false);
  });
});
