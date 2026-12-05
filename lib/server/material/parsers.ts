import "server-only";
import { extractText, getDocumentProxy } from "unpdf";
import mammoth from "mammoth";
import JSZip from "jszip";
import { chunkLines, chunkUnit, chunkUnits, type DraftChunk } from "@/lib/material/chunk";
import type { MaterialKind } from "@/db/schema";

export class ExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExtractionError";
  }
}

export async function parsePdf(bytes: Uint8Array): Promise<DraftChunk[]> {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: false });
  const chunks = chunkUnits(text.map((t, i) => ({ text: t, locator: { page: i + 1 } })));
  if (!chunks.length) {
    throw new ExtractionError("No text found in this PDF. If it's a scan, upload the pages as images instead.");
  }
  return chunks;
}

export async function parseDocx(bytes: Uint8Array): Promise<DraftChunk[]> {
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  // Word has no reliable pages; chunk on paragraphs with a page-less locator.
  const chunks = chunkUnit(value, {}).map((c, i, all) => ({
    ...c,
    locator: all.length > 1 ? { page: i + 1 } : {},
  }));
  if (!chunks.length) throw new ExtractionError("This document has no text.");
  return chunks;
}

function xmlText(xml: string): string {
  // Paragraphs (<a:p>) become lines; runs (<a:t>) are concatenated.
  return xml
    .split(/<\/a:p>/)
    .map((p) =>
      Array.from(p.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g))
        .map((m) => decodeXml(m[1]))
        .join(""),
    )
    .filter((line) => line.trim())
    .join("\n");
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

export async function parsePptx(bytes: Uint8Array): Promise<DraftChunk[]> {
  const zip = await JSZip.loadAsync(bytes);
  const slideFiles = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)![1]) - Number(b.match(/(\d+)\.xml$/)![1]));

  const units: { text: string; locator: { slide: number } }[] = [];
  for (const file of slideFiles) {
    const n = Number(file.match(/(\d+)\.xml$/)![1]);
    const slideText = xmlText(await zip.file(file)!.async("string"));
    const notesFile = zip.file(`ppt/notesSlides/notesSlide${n}.xml`);
    const notes = notesFile ? xmlText(await notesFile.async("string")).replace(/^\d+$/m, "").trim() : "";
    const text = notes ? `${slideText}\n\nSpeaker notes:\n${notes}` : slideText;
    units.push({ text, locator: { slide: n } });
  }
  const chunks = chunkUnits(units);
  if (!chunks.length) throw new ExtractionError("No text found on these slides.");
  return chunks;
}

export function parsePlain(bytes: Uint8Array): DraftChunk[] {
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  const chunks = chunkLines(text);
  if (!chunks.length) throw new ExtractionError("This file is empty.");
  return chunks;
}

/** Text-based kinds. Images go through the vision model (lib/server/material/image.ts). */
export async function parseByKind(kind: Exclude<MaterialKind, "image">, bytes: Uint8Array): Promise<DraftChunk[]> {
  switch (kind) {
    case "pdf":
      return parsePdf(bytes);
    case "docx":
      return parseDocx(bytes);
    case "pptx":
      return parsePptx(bytes);
    case "text":
    case "code":
      return parsePlain(bytes);
  }
}
