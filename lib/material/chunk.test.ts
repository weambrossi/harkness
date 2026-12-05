import { describe, expect, it } from "vitest";
import { chunkLines, chunkUnit, chunkUnits } from "./chunk";

describe("chunkUnit", () => {
  it("keeps a short page as one chunk with its locator", () => {
    expect(chunkUnit("Hello world", { page: 3 })).toEqual([{ locator: { page: 3 }, text: "Hello world" }]);
  });

  it("drops empty pages", () => {
    expect(chunkUnit("  \n\n ", { page: 1 })).toEqual([]);
  });

  it("splits long pages on paragraph boundaries, never empty, all under budget-ish", () => {
    const para = "Sentence about databases. ".repeat(20).trim();
    const page = Array.from({ length: 10 }, () => para).join("\n\n");
    const chunks = chunkUnit(page, { page: 2 }, 1500);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.text.trim().length).toBeGreaterThan(0);
      expect(c.text.length).toBeLessThanOrEqual(1500 + 600);
      expect(c.locator).toEqual({ page: 2 });
    }
  });

  it("hard-splits a single giant paragraph", () => {
    const chunks = chunkUnit("word ".repeat(2000), { page: 1 }, 1000);
    expect(chunks.length).toBeGreaterThan(5);
  });
});

describe("chunkUnits", () => {
  it("never merges across pages", () => {
    const chunks = chunkUnits([
      { text: "Page one", locator: { page: 1 } },
      { text: "Page two", locator: { page: 2 } },
    ]);
    expect(chunks.map((c) => c.locator.page)).toEqual([1, 2]);
  });
});

describe("chunkLines", () => {
  it("keeps indentation exactly and records line ranges", () => {
    const code = "def f():\n    return 1\n\nclass A:\n    pass";
    const [chunk] = chunkLines(code);
    expect(chunk.text).toBe(code);
    expect(chunk.locator).toEqual({ lineStart: 1, lineEnd: 5 });
  });

  it("splits long files into contiguous line ranges", () => {
    const code = Array.from({ length: 400 }, (_, i) => `line ${i + 1} ${"x".repeat(20)}`).join("\n");
    const chunks = chunkLines(code, 1500);
    expect(chunks.length).toBeGreaterThan(1);
    for (let i = 1; i < chunks.length; i++) {
      expect(chunks[i].locator.lineStart).toBe(chunks[i - 1].locator.lineEnd! + 1);
    }
    expect(chunks.at(-1)!.locator.lineEnd).toBe(400);
  });
});
