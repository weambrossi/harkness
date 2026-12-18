import { expect, test } from "vitest";
import { LINE_MS, lineAt, loadingLines } from "./loadingLines";

const students = [
  { id: "a", name: "Ana" },
  { id: "d", name: "Dev" },
];

test("students who asked something get lines about their questions", () => {
  const lines = loadingLines(students, ["d"]);
  expect(lines[0].text).toBe("Loading your responses");
  expect(lines).toContainEqual({ text: "Checking Dev's confusion rate", studentId: "d" });
  expect(lines).toContainEqual({ text: "Borrowing Ana's notes", studentId: "a" });
});

test("a class with nobody in it still has lines", () => {
  expect(loadingLines([], []).length).toBeGreaterThan(2);
});

test("lines loop without repeating the opening ones", () => {
  expect(lineAt(0, 5)).toBe(0);
  expect(lineAt(4 * LINE_MS, 5)).toBe(4);
  expect(lineAt(5 * LINE_MS, 5)).toBe(2);
  expect(lineAt(8 * LINE_MS, 5)).toBe(2);
});
