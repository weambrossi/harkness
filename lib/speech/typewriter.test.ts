import { describe, expect, it } from "vitest";
import { visibleChars } from "./typewriter";

describe("visibleChars", () => {
  it("types at a steady pace without alignment", () => {
    expect(visibleChars("hello world", 0)).toBe(0);
    expect(visibleChars("hello world", 100, { charsPerSecond: 50 })).toBe(5);
    expect(visibleChars("hello world", 10_000)).toBe(11);
  });

  it("follows alignment start times", () => {
    const startTimes = [0, 0.1, 0.2, 0.3, 0.4];
    expect(visibleChars("abcde", 50, { startTimes })).toBe(1);
    expect(visibleChars("abcde", 250, { startTimes })).toBe(3);
    expect(visibleChars("abcde", 1000, { startTimes })).toBe(5);
  });

  it("scales when alignment length differs from the shown text", () => {
    const startTimes = [0, 0.5];
    expect(visibleChars("abcdef", 100, { startTimes })).toBe(3);
  });
});
