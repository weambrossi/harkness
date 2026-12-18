/**
 * Matching a review that was started while the Teacher was still talking
 * against what they ended up saying. Pure.
 */
const tokens = (text: string) => text.split(/\s+/).filter(Boolean);
const norm = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** A draft covering less of the final text than this isn't worth using. */
const MIN_COVERAGE = 0.5;
/** Speech recognition rewords a little between passes; this much must still agree. */
const MIN_AGREEMENT = 0.8;
/** A leftover shorter than this is wording drift, not something new to review. */
const MIN_TAIL_WORDS = 5;

/** Whether `draft` is the start of `final`: what it covered, and what came after it. Null when it isn't. */
export function matchDraft(draft: string, final: string): { covered: string; tail: string; coverage: number } | null {
  const d = tokens(draft);
  const f = tokens(final);
  if (!d.length || !f.length) return null;
  const coverage = Math.min(1, d.length / f.length);
  if (coverage < MIN_COVERAGE) return null;

  const left = new Map<string, number>();
  for (const w of f.slice(0, d.length + 3)) left.set(norm(w), (left.get(norm(w)) ?? 0) + 1);
  let agree = 0;
  for (const w of d) {
    const n = left.get(norm(w)) ?? 0;
    if (n > 0) {
      agree++;
      left.set(norm(w), n - 1);
    }
  }
  if (agree / d.length < MIN_AGREEMENT) return null;

  const tail = f.slice(d.length);
  return tail.length >= MIN_TAIL_WORDS
    ? { covered: f.slice(0, d.length).join(" "), tail: tail.join(" "), coverage }
    : { covered: final, tail: "", coverage };
}

/** New words since the last draft before another is worth starting. */
export const DRAFT_STEP_WORDS = 10;
export const wordCount = (text: string) => tokens(text).length;
