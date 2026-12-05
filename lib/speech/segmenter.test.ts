import { describe, expect, it } from "vitest";
import { createSegmenter } from "./segmenter";

const opts = { pauseMs: 1200, maxSegmentMs: 25_000 };

describe("createSegmenter", () => {
  it("merges words separated by short gaps into one utterance", () => {
    const s = createSegmenter(opts);
    s.onResult({ interimText: "a primary", at: 0 });
    s.onResult({ interimText: "a primary key is", at: 600 });
    expect(s.tick(1500)).toBeNull(); // 900 ms since last word
    s.onResult({ finalText: "a primary key is unique", interimText: "", at: 1500 });
    expect(s.tick(2000)).toBeNull();
    expect(s.tick(2700)).toBe("a primary key is unique");
    expect(s.tick(5000)).toBeNull();
  });

  it("splits at a pause", () => {
    const s = createSegmenter(opts);
    s.onResult({ finalText: "first idea", interimText: "", at: 0 });
    expect(s.tick(1200)).toBe("first idea");
    s.onResult({ finalText: "second idea", interimText: "", at: 3000 });
    expect(s.tick(4300)).toBe("second idea");
  });

  it("flushes interim-only speech after a pause (browser never finalized it)", () => {
    const s = createSegmenter(opts);
    s.onResult({ interimText: "so basically", at: 0 });
    expect(s.tick(1300)).toBe("so basically");
  });

  it("never creates empty segments", () => {
    const s = createSegmenter(opts);
    s.onResult({ interimText: "   ", at: 0 });
    expect(s.tick(5000)).toBeNull();
  });

  it("flushes a long monologue at the max length using finalized text only", () => {
    const s = createSegmenter(opts);
    let t = 0;
    s.onResult({ finalText: "sentence one", interimText: "", at: t });
    for (t = 500; t < 26_000; t += 500) s.onResult({ interimText: "still talking", at: t });
    expect(s.tick(26_000)).toBe("sentence one");
    expect(s.current()).toBe("still talking");
  });

  it("reset drops what was heard", () => {
    const s = createSegmenter(opts);
    s.onResult({ finalText: "student voice leaking in", interimText: "", at: 0 });
    s.reset();
    expect(s.tick(10_000)).toBeNull();
  });
});
