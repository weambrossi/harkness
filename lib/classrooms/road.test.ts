import { describe, expect, test } from "vitest";
import { nextConceptIndex, ROAD_GAP, roadStops } from "./road";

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
  test("starts on the centre line and stays narrow", () => {
    expect(roadStops(0)).toEqual([]);
    expect(stops[0].x).toBe(0);
    for (const { x } of stops) expect(Math.abs(x)).toBeLessThanOrEqual(72);
  });
  test("stops are evenly spaced along the curve", () => {
    for (let i = 1; i < stops.length; i++) {
      const gap = Math.hypot(stops[i].x - stops[i - 1].x, stops[i].y - stops[i - 1].y);
      expect(Math.abs(gap - ROAD_GAP)).toBeLessThan(1);
    }
  });
});
