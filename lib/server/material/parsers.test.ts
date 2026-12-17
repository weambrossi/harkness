import { describe, expect, it } from "vitest";
import { ExtractionError, parseDocx, parsePdf, parsePlain, parsePptx } from "./parsers";
import { makeDocx, makePdf, makePptx } from "@/test/fixtures";

describe("parsePdf", () => {
  it("extracts text per page with page locators", async () => {
    const chunks = await parsePdf(makePdf(["Primary keys are unique", "Foreign keys reference rows", "Indexes speed lookups"]));
    expect(chunks.map((c) => c.locator.page)).toEqual([1, 2, 3]);
    expect(chunks[0].text).toContain("Primary keys are unique");
    expect(chunks[2].text).toContain("Indexes");
  });

  it("fails clearly when a PDF has no text", async () => {
    await expect(parsePdf(makePdf(["", ""]))).rejects.toBeInstanceOf(ExtractionError);
  });
});

describe("parseDocx", () => {
  it("extracts paragraphs in order", async () => {
    const chunks = await parseDocx(await makeDocx(["Normalization", "First normal form removes repeating groups."]));
    const text = chunks.map((c) => c.text).join("\n");
    expect(text.indexOf("Normalization")).toBeLessThan(text.indexOf("First normal form"));
  });
});

describe("parsePptx", () => {
  it("extracts slides in numeric order with slide locators and speaker notes", async () => {
    const slides = Array.from({ length: 10 }, (_, i) => ({ lines: [`Slide title ${i + 1}`], notes: i === 0 ? "Say hello" : undefined }));
    const chunks = await parsePptx(await makePptx(slides));
    expect(chunks.map((c) => c.locator.slide)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(chunks[0].text).toContain("Speaker notes:");
    expect(chunks[0].text).toContain("Say hello");
    expect(chunks[9].text).toContain("Slide title 10");
  });

  it("decodes XML entities", async () => {
    const [chunk] = await parsePptx(await makePptx([{ lines: ["A &amp; B &lt; C"] }]));
    expect(chunk.text).toBe("A & B < C");
  });
});

describe("parsePlain", () => {
  it("keeps code exactly", () => {
    const code = "SELECT *\n  FROM users\n WHERE id = 1;";
    const [chunk] = parsePlain(new TextEncoder().encode(code));
    expect(chunk.text).toBe(code);
  });
});
