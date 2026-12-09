import "server-only";
import fs from "node:fs";
import path from "node:path";
import { chunkUnit } from "@/lib/course/chunk";
import { buildIndex, retrieve, type Passage, type PassageIndex } from "@/lib/course/retrieve";
import { readingById } from "@/lib/course/syllabus";
import { corpusPath } from "@/lib/server/env";

/**
 * The FYSM 168 corpus (course-data/corpus.json, built by
 * scripts/course/build_corpus.py), split into ~1,500-char passages and
 * indexed once per server process.
 */
type CorpusFile = { readings: { id: string; pages: { label: string; text: string }[] }[] };

export class CorpusMissingError extends Error {
  constructor(file: string) {
    super(`Course corpus not found at ${file}. Run: python3 -I scripts/course/build_corpus.py`);
    this.name = "CorpusMissingError";
  }
}

const globalForCorpus = globalThis as unknown as { fysmCorpus?: PassageIndex };

export function corpusIndex(): PassageIndex {
  if (globalForCorpus.fysmCorpus) return globalForCorpus.fysmCorpus;
  const file = path.resolve(/*turbopackIgnore: true*/ process.cwd(), corpusPath());
  if (!fs.existsSync(file)) throw new CorpusMissingError(file);
  const data = JSON.parse(fs.readFileSync(file, "utf8")) as CorpusFile;
  const passages: Passage[] = [];
  for (const r of data.readings) {
    for (const page of r.pages) {
      chunkUnit(page.text, page.label).forEach((c, i) => {
        passages.push({ id: `${r.id}:${passages.length}`, readingId: r.id, label: i ? `${page.label} (cont.)` : page.label, text: c.text });
      });
    }
  }
  globalForCorpus.fysmCorpus = buildIndex(passages);
  return globalForCorpus.fysmCorpus;
}

export function corpusAvailable(): boolean {
  try {
    corpusIndex();
    return true;
  } catch {
    return false;
  }
}

/** Passages for one exam item: its readings first, the whole course if it has none. */
export function passagesFor(opts: { readingIds: string[]; query: string; budgetChars: number }): Passage[] {
  const index = corpusIndex();
  const inCorpus = opts.readingIds.filter((id) => readingById(id)?.available);
  return retrieve(index, {
    query: opts.query,
    readingIds: inCorpus,
    budgetChars: opts.budgetChars,
    pinFirstOf: inCorpus,
  });
}

/** For tests: use a small in-memory corpus. */
export function setCorpusForTests(passages: Passage[] | null) {
  globalForCorpus.fysmCorpus = passages ? buildIndex(passages) : undefined;
}
