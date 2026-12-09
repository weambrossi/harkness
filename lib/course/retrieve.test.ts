import { describe, expect, it } from "vitest";
import { buildIndex, retrieve, tokenize, type Passage } from "./retrieve";

const passages: Passage[] = [
  { id: "a1", readingId: "plato-cave", label: "p. 1", text: "Prisoners chained in a cave see only shadows on the wall." },
  { id: "a2", readingId: "plato-cave", label: "p. 2", text: "The freed prisoner climbs toward the sun and is dazzled." },
  { id: "b1", readingId: "locke", label: "p. 310", text: "The state of nature has a law of nature to govern it, which obliges every one." },
  { id: "b2", readingId: "locke", label: "p. 311", text: "Property: every man has a property in his own person, and the labour of his body." },
  { id: "c1", readingId: "hobbes", label: "p. 185", text: "In the state of nature the life of man is solitary, poor, nasty, brutish, and short." },
];
const index = buildIndex(passages);

describe("tokenize", () => {
  it("drops stop words and folds simple plurals", () => {
    expect(tokenize("The shadows of the prisoners")).toEqual(["shadow", "prisoner"]);
  });
});

describe("retrieve", () => {
  it("ranks passages by overlap with the query", () => {
    const out = retrieve(index, { query: "what is the state of nature?", budgetChars: 10_000 });
    expect(out.map((p) => p.id)).toEqual(expect.arrayContaining(["b1", "c1"]));
    expect(out.map((p) => p.id)).not.toContain("a1");
  });

  it("stays inside the item's readings", () => {
    const out = retrieve(index, { query: "state of nature", readingIds: ["locke"], budgetChars: 10_000 });
    expect(out.every((p) => p.readingId === "locke")).toBe(true);
    expect(out[0].id).toBe("b1");
  });

  it("falls back to the reading itself when nothing matches", () => {
    const out = retrieve(index, { query: "zebra", readingIds: ["plato-cave"], budgetChars: 10_000 });
    expect(out.map((p) => p.id)).toEqual(["a1", "a2"]);
  });

  it("keeps within the character budget and pins a reading's opening", () => {
    const out = retrieve(index, { query: "property labour", readingIds: ["locke"], budgetChars: 90, pinFirstOf: ["locke"] });
    expect(out.map((p) => p.id)).toEqual(["b1"]);
  });
});
