import { describe, expect, it } from "vitest";
import { seats } from "./seats";

describe("seats", () => {
  it.each([1, 3, 4, 5, 8])("returns %i distinct in-bounds seats", (n) => {
    const s = seats(n);
    expect(s).toHaveLength(n);
    const keys = new Set(s.map((p) => `${p.x},${p.y}`));
    expect(keys.size).toBe(n);
    for (const p of s) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(1);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(1);
    }
  });

  it("is symmetric left/right", () => {
    const s = seats(5);
    for (let i = 0; i < 5; i++) {
      expect(s[i].x + s[4 - i].x).toBeCloseTo(1, 2);
      expect(s[i].y).toBeCloseTo(s[4 - i].y, 3);
    }
  });

  it("puts a single student at the far end, centred", () => {
    const [only] = seats(1);
    expect(only.x).toBeCloseTo(0.5, 2);
    expect(only.y).toBeLessThan(0.4);
  });

  it("keeps neighbours apart for 8 students", () => {
    const s = seats(8);
    for (let i = 1; i < s.length; i++) {
      const d = Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y);
      expect(d).toBeGreaterThan(0.08);
    }
  });

  it("returns nothing for zero", () => {
    expect(seats(0)).toEqual([]);
  });
});
