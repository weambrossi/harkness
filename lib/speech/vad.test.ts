import { describe, expect, it } from "vitest";
import { createVad, type VadEvent } from "./vad";

/** Feeds a timeline of [durationMs, level] steps at 50 ms and collects events. */
function run(steps: [number, number][], opts = { pauseMs: 1000, maxSegmentMs: 10_000 }) {
  const vad = createVad(opts);
  const events: { at: number; e: VadEvent }[] = [];
  let at = 0;
  for (const [ms, level] of steps) {
    for (let t = 0; t < ms; t += 50) {
      const e = vad.feed(level, at);
      if (e) events.push({ at, e });
      at += 50;
    }
  }
  return events;
}

describe("createVad", () => {
  it("ends an utterance after the pause", () => {
    const events = run([[500, 0.002], [1500, 0.1], [1200, 0.002]]);
    expect(events.map((x) => x.e)).toEqual(["start", "end"]);
    expect(events[1].at).toBe(500 + 1500 - 50 + 1000);
  });

  it("does not end during a short breath", () => {
    const events = run([[300, 0.002], [800, 0.1], [400, 0.002], [800, 0.1], [1100, 0.002]]);
    expect(events.map((x) => x.e)).toEqual(["start", "end"]);
  });

  it("discards a click too short to be speech", () => {
    const events = run([[500, 0.002], [100, 0.2], [1200, 0.002]]);
    expect(events.map((x) => x.e)).toEqual(["start", "discard"]);
  });

  it("cuts a long monologue and keeps listening", () => {
    const events = run([[200, 0.002], [12_000, 0.1], [1100, 0.002]], { pauseMs: 1000, maxSegmentMs: 5000 });
    expect(events.map((x) => x.e)).toEqual(["start", "cut", "cut", "end"]);
  });

  it("adapts to steady background noise", () => {
    const events = run([[3000, 0.03], [1500, 0.2], [1200, 0.03]]);
    expect(events.map((x) => x.e)).toEqual(["start", "end"]);
  });
});
