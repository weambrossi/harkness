import { describe, expect, it } from "vitest";
import { MAX_TILT_DEG, seededTilt } from "./seededTilt";

describe("seededTilt", () => {
  it("is deterministic for the same id", () => {
    expect(seededTilt("classroom_abc")).toBe(seededTilt("classroom_abc"));
  });

  it("stays within ±1.5°", () => {
    for (let i = 0; i < 2000; i++) {
      const t = seededTilt(`id-${i}`);
      expect(Math.abs(t)).toBeLessThanOrEqual(MAX_TILT_DEG);
    }
  });

  it("varies across ids", () => {
    const values = new Set(Array.from({ length: 50 }, (_, i) => seededTilt(`n${i}`)));
    expect(values.size).toBeGreaterThan(20);
  });
});
