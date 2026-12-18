import { expect, test } from "vitest";
import { daysAgo } from "./daysAgo";

const now = new Date(2026, 11, 18, 0, 30);

test("counts calendar days", () => {
  expect(daysAgo(new Date(2026, 11, 18, 0, 5), now)).toBe("today");
  expect(daysAgo(new Date(2026, 11, 17, 23, 50), now)).toBe("yesterday");
  expect(daysAgo(new Date(2026, 11, 16, 23, 50), now)).toBe("2 days ago");
});

test("switches to a date after two weeks", () => {
  expect(daysAgo(new Date(2026, 10, 2), now)).toMatch(/^on .*2/);
  expect(daysAgo(new Date(2025, 10, 2), now)).toContain("2025");
});

test("never goes negative", () => expect(daysAgo(new Date(2026, 11, 19), now)).toBe("today"));
