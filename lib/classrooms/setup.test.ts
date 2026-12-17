import { describe, expect, it } from "vitest";
import { setupHiddenCookie, setupSteps } from "./setup";

describe("setupSteps", () => {
  it("marks the classroom done and material/students independently", () => {
    expect(setupSteps({ materials: 0, students: 0 }).map((s) => s.done)).toEqual([true, false, false]);
    expect(setupSteps({ materials: 0, students: 3 }).map((s) => s.done)).toEqual([true, false, true]);
    expect(setupSteps({ materials: 2, students: 0 }).map((s) => s.done)).toEqual([true, true, false]);
  });

  it("namespaces the hidden cookie per classroom", () => {
    expect(setupHiddenCookie("abc")).toBe("harkness-setup-hidden-abc");
  });
});
