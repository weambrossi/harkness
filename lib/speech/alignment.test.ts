import { describe, expect, it } from "vitest";
import { appendAlignment } from "./alignment";

describe("appendAlignment", () => {
  it("keeps absolute timelines as they are", () => {
    let acc = { startTimes: [] as number[], lastEnd: 0 };
    acc = appendAlignment(acc, { characters: ["a", "b"], startTimes: [0, 0.1], endTimes: [0.1, 0.2] });
    acc = appendAlignment(acc, { characters: ["c"], startTimes: [0.2], endTimes: [0.3] });
    expect(acc.startTimes).toEqual([0, 0.1, 0.2]);
  });

  it("offsets chunk-relative timelines", () => {
    let acc = { startTimes: [] as number[], lastEnd: 0 };
    acc = appendAlignment(acc, { characters: ["a", "b"], startTimes: [0, 0.5], endTimes: [0.5, 1] });
    acc = appendAlignment(acc, { characters: ["c", "d"], startTimes: [0, 0.4], endTimes: [0.4, 0.8] });
    expect(acc.startTimes).toEqual([0, 0.5, 1, 1.4]);
    expect(acc.lastEnd).toBeCloseTo(1.8);
  });

  it("ignores empty chunks", () => {
    const acc = { startTimes: [0], lastEnd: 0.1 };
    expect(appendAlignment(acc, null)).toBe(acc);
  });
});
