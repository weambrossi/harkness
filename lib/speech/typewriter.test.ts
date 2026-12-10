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

  it("scales down when the voice read a longer, normalised text", () => {
    // 12 spoken characters for a 6-character line; 6 of them have started.
    const startTimes = Array.from({ length: 12 }, (_, i) => i * 0.1);
    expect(visibleChars("abcdef", 550, { startTimes })).toBe(3);
  });
});

describe("visibleChars with streaming alignment", () => {
  it("doesn't race ahead when only the first chunk of timings has arrived", () => {
    const text = "x".repeat(100);
    const firstChunk = Array.from({ length: 30 }, (_, i) => i * 0.05); // 30 chars over 1.5 s
    expect(visibleChars(text, 1_000, { startTimes: firstChunk })).toBe(21);
  });
});
