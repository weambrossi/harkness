// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { ConceptRoad, type RoadConcept } from "./concept-road";

const concept = (over: Partial<RoadConcept> & { id: string; title: string }): RoadConcept => ({
  summary: "",
  rating: "untaught",
  score: null,
  sessions: 0,
  lastTaughtAt: null,
  latestSession: null,
  scoring: false,
  ...over,
});

const roots = concept({
  id: "roots",
  title: "Plant roots",
  summary: "How plants take up water.",
  rating: "strong",
  score: 84,
  sessions: 2,
  lastTaughtAt: new Date(),
  latestSession: { id: "s2", overall: 61 },
});
const leaves = concept({ id: "leaves", title: "Leaves", summary: "How plants make sugars." });

const road = (concepts: RoadConcept[], nextIndex = 1) => (
  <ConceptRoad classroomId="plants" concepts={concepts} nextIndex={nextIndex} walker={null} />
);
const stopOf = (title: string) => screen.getByRole("button", { name: new RegExp(`^${title}`) });
const face = (title: string) => stopOf(title).querySelector(".road-stop")!;

afterEach(cleanup);

test("hover shows only title, mastery and score, and survives moving into the card", () => {
  render(road([roots, leaves]));
  const stop = stopOf("Plant roots");
  expect(screen.queryByText("Mastered")).toBeNull();

  fireEvent.pointerOver(stop, { pointerType: "mouse" });
  const status = screen.getByText("Mastered");
  expect(screen.getByText("84/100")).toBeTruthy();
  expect(screen.queryByText("How plants take up water.")).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
  expect(stop.getAttribute("aria-expanded")).toBe("false");

  fireEvent.pointerOut(stop, { pointerType: "mouse", relatedTarget: status });
  expect(screen.getByText("Mastered")).toBeTruthy();
  fireEvent.pointerOut(status, { pointerType: "mouse", relatedTarget: document.body });
  expect(screen.queryByText("Mastered")).toBeNull();
});

test("click opens details that persist until a click outside", () => {
  render(road([roots, leaves]));
  const stop = stopOf("Plant roots");
  fireEvent.click(stop);
  expect(stop.getAttribute("aria-expanded")).toBe("true");
  const card = within(document.getElementById(stop.getAttribute("aria-controls")!)!);
  expect(card.getByText("How plants take up water.")).toBeTruthy();
  expect(card.getByText("2 scored sessions · Last taught today")).toBeTruthy();
  expect(card.getByText("Whole session").textContent).toBe("Whole session 61/100");
  expect(card.getByRole("link", { name: "Teach it again" }).getAttribute("href")).toBe("/classrooms/plants/sessions/new?concept=roots");
  expect(card.getByRole("link", { name: "View session report" }).getAttribute("href")).toBe("/classrooms/plants/sessions/s2/report");

  fireEvent.pointerOut(stop, { pointerType: "mouse", relatedTarget: document.body });
  fireEvent.pointerDown(card.getByText("Mastered"));
  expect(stop.getAttribute("aria-expanded")).toBe("true");
  fireEvent.pointerDown(document.body);
  expect(stop.getAttribute("aria-expanded")).toBe("false");
});

test("touch doesn't hover, and Escape returns focus from the card to the stop", () => {
  render(road([roots, leaves]));
  const stop = stopOf("Leaves");
  fireEvent.pointerOver(stop, { pointerType: "touch" });
  expect(screen.queryByText("Not taught")).toBeNull();

  fireEvent.click(stop);
  expect(screen.getByText("Not taught")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "View session report" })).toBeNull();
  const teach = screen.getByRole("link", { name: "Teach this" });
  act(() => teach.focus());
  fireEvent.keyDown(teach, { key: "Escape" });
  expect(stop.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(stop);
});

test("each tier has its own colour, icon and label, and Next never hides it", () => {
  const tiers = [
    concept({ id: "a", title: "Alpha", rating: "weak", score: 20 }),
    concept({ id: "b", title: "Beta", rating: "okay", score: 55 }),
    concept({ id: "c", title: "Gamma", rating: "strong", score: 90 }),
  ];
  render(road(tiers, 0));
  expect(stopOf("Alpha").getAttribute("aria-label")).toBe("Alpha, Needs work, 20 out of 100, next concept");
  expect(stopOf("Beta").getAttribute("aria-label")).toBe("Beta, Keep practicing, 55 out of 100");
  expect(stopOf("Gamma").getAttribute("aria-label")).toBe("Gamma, Mastered, 90 out of 100");
  expect(face("Alpha").className).toMatch(/road-stop-weak.*road-stop-next/);
  expect(face("Beta").className).toContain("road-stop-okay");
  expect(face("Gamma").className).toContain("road-stop-strong");
  expect(new Set(["Alpha", "Beta", "Gamma"].map((t) => face(t).querySelector("svg")!.innerHTML)).size).toBe(3);
  expect(within(stopOf("Alpha")).getByText("Next")).toBeTruthy();
});

test("an open card follows a first lesson from Scoring… to its score", () => {
  const { rerender } = render(road([{ ...leaves, scoring: true, lastTaughtAt: new Date() }], 0));
  const stop = stopOf("Leaves");
  fireEvent.click(stop);
  expect(face("Leaves").className).toContain("road-stop-todo");
  expect(within(stop).getByText("Scoring…")).toBeTruthy();
  expect(screen.queryByText("Not taught")).toBeNull();

  rerender(road([{ ...leaves, rating: "okay", score: 58, sessions: 1, latestSession: { id: "s1", overall: 70 } }], 0));
  expect(stop.getAttribute("aria-expanded")).toBe("true");
  expect(face("Leaves").className).toContain("road-stop-okay");
  expect(screen.getByText("Keep practicing")).toBeTruthy();
  expect(screen.getByText("58/100")).toBeTruthy();
  expect(screen.queryByText("Scoring…")).toBeNull();
});

test("a later session being scored keeps the last mastery and score", () => {
  render(road([{ ...roots, scoring: true }, leaves]));
  fireEvent.click(stopOf("Plant roots"));
  expect(face("Plant roots").className).toContain("road-stop-strong");
  expect(screen.getByText("Mastered")).toBeTruthy();
  expect(screen.getByText("84/100")).toBeTruthy();
  expect(screen.getByText("Scoring a new session…")).toBeTruthy();
});
