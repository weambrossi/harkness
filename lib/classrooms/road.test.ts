import { describe, expect, test } from "vitest";
import { nextConceptIndex, roadPath, roadStop } from "./road";

const no = { rating: "untaught", score: null } as const;
const yes = (score: number) => ({ rating: "okay", score }) as const;

describe("nextConceptIndex", () => {
  test("no concepts", () => expect(nextConceptIndex([])).toBe(-1));
  test("starts at the first concept", () => expect(nextConceptIndex([no, no])).toBe(0));
  test("carries on after the furthest one taught, even past a skipped one", () =>
    expect(nextConceptIndex([yes(80), no, yes(60), no])).toBe(3));
  test("goes back to a skipped one when the end is taught", () => expect(nextConceptIndex([yes(80), no, yes(60)])).toBe(1));
  test("picks the weakest when all are taught", () => expect(nextConceptIndex([yes(80), yes(40), yes(60)])).toBe(1));
});

describe("road", () => {
  test("stops stay on the page and off its middle, so labels fit", () => {
    for (let i = 0; i < 24; i++) {
      const { x } = roadStop(i);
      expect(x).toBeGreaterThanOrEqual(20);
      expect(x).toBeLessThanOrEqual(80);
      expect(Math.abs(x - 50)).toBeGreaterThanOrEqual(15);
    }
  });
  test("path has one curve between each pair of stops", () => {
    expect(roadPath(0)).toBe("");
    expect(roadPath(4).match(/C/g)).toHaveLength(3);
  });
});
