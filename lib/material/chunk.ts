import type { Locator } from "./types";

export type DraftChunk = { locator: Locator; text: string };

export const TARGET_CHUNK_CHARS = 1500;

/** Rough token estimate used for prompt budgeting. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function normalise(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Split one unit (a page or slide) into ~1,500-char chunks on paragraph
 * boundaries. Never crosses units, so every chunk keeps its page/slide locator.
 */
export function chunkUnit(text: string, locator: Locator, target = TARGET_CHUNK_CHARS): DraftChunk[] {
  const clean = normalise(text);
  if (!clean) return [];
  if (clean.length <= target) return [{ locator, text: clean }];

  const paragraphs = clean.split(/\n\n+/);
  const out: DraftChunk[] = [];
  let current = "";
  for (const para of paragraphs) {
    // A single huge paragraph: hard-split on sentence-ish boundaries.
    const pieces = para.length > target ? splitLong(para, target) : [para];
    for (const piece of pieces) {
      if (current && current.length + piece.length + 2 > target) {
        out.push({ locator, text: current });
        current = piece;
      } else {
        current = current ? `${current}\n\n${piece}` : piece;
      }
    }
  }
  if (current) out.push({ locator, text: current });
  return out;
}

function splitLong(text: string, target: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > target) {
    let cut = rest.lastIndexOf(". ", target);
    if (cut < target * 0.5) cut = rest.lastIndexOf(" ", target);
    if (cut < target * 0.5) cut = target;
    out.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** Pages (or slides) → chunks, in order. */
export function chunkUnits(units: { text: string; locator: Locator }[]): DraftChunk[] {
  return units.flatMap((u) => chunkUnit(u.text, u.locator));
}

/**
 * Plain text and code: chunk by line ranges so indentation is kept exactly and
 * every chunk has a lineStart/lineEnd locator.
 */
export function chunkLines(text: string, target = TARGET_CHUNK_CHARS): DraftChunk[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: DraftChunk[] = [];
  let start = 0;
  let buf: string[] = [];
  let size = 0;

  const flush = (endIndex: number) => {
    const body = buf.join("\n");
    if (body.trim()) out.push({ locator: { lineStart: start + 1, lineEnd: endIndex + 1 }, text: body });
    buf = [];
    size = 0;
  };

  lines.forEach((line, i) => {
    if (size > 0 && size + line.length + 1 > target) {
      flush(i - 1);
      start = i;
    }
    buf.push(line);
    size += line.length + 1;
  });
  if (buf.length) flush(lines.length - 1);
  return out;
}

/** Evenly sample chunks so a single huge file fits the budget. */
export function fitToBudget<T extends { tokenEstimate: number }>(chunks: T[], budget: number): T[] {
  const total = chunks.reduce((n, c) => n + c.tokenEstimate, 0);
  if (total <= budget) return chunks;
  const keepRatio = budget / total;
  const out: T[] = [];
  let acc = 0;
  chunks.forEach((c, i) => {
    acc += keepRatio;
    if (acc >= 1 || i === 0) {
      out.push(c);
      acc -= 1;
    }
  });
  return out;
}
