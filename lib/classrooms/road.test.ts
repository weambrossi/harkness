import { describe, expect, test } from "vitest";
import { nextConceptIndex, ROAD_GAP, ROAD_SWING, roadStops } from "./road";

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
  const stops = roadStops(24);
  test("zigzags either side of the centre line", () => {
    expect(roadStops(0)).toEqual([]);
    stops.forEach(({ x }, i) => expect(x).toBe(i % 2 ? ROAD_SWING : -ROAD_SWING));
  });
  test("every leg runs along the isometric floorboards: two across for one down", () => {
    for (let i = 1; i < stops.length; i++) {
      const dy = stops[i].y - stops[i - 1].y;
      expect(dy).toBe(ROAD_GAP);
      expect(Math.abs(stops[i].x - stops[i - 1].x)).toBe(dy * 2);
    }
  });
});
