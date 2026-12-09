import { describe, expect, it } from "vitest";
import { chunkUnit } from "./chunk";

describe("chunkUnit", () => {
  it("keeps a short page as one chunk with its locator", () => {
    expect(chunkUnit("Hello world", "p. 3")).toEqual([{ locator: "p. 3", text: "Hello world" }]);
  });

  it("drops empty pages", () => {
    expect(chunkUnit("  \n\n ", "p. 1")).toEqual([]);
  });

  it("splits long pages on paragraph boundaries, never empty, all under budget-ish", () => {
    const para = "Sentence about databases. ".repeat(20).trim();
    const page = Array.from({ length: 10 }, () => para).join("\n\n");
    const chunks = chunkUnit(page, "p. 2", 1500);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.text.trim().length).toBeGreaterThan(0);
      expect(c.text.length).toBeLessThanOrEqual(1500 + 600);
      expect(c.locator).toEqual("p. 2");
    }
  });

  it("hard-splits a single giant paragraph", () => {
    const chunks = chunkUnit("word ".repeat(2000), "p. 1", 1000);
    expect(chunks.length).toBeGreaterThan(5);
  });
});
