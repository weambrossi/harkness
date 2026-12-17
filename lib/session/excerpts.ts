/**
 * Picks material excerpts for live prompts within a character budget
 * (TASKS "Latency and cost notes": excerpts only for the current concept in
 * Guided mode, or the concepts the Teacher is talking about in Open mode).
 */
export type ExcerptCandidate = { id: string; text: string; conceptIds: string[] };

const STOP = new Set(
  "the a an and or but of to in on at for with is are was were be been it this that these those as by from into about can will would should could not no yes you we they he she i so if then than there their its our your".split(
    " ",
  ),
);

export function keywords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

function overlap(a: Set<string>, b: Set<string>) {
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n;
}

/**
 * Guided: chunks of `focusConceptIds` first (in order), then others that overlap
 * the recent text. Open: ranked purely by keyword overlap with the recent text
 * plus the concept titles it mentions.
 */
export function pickExcerpts(
  chunks: ExcerptCandidate[],
  opts: { focusConceptIds: string[]; recentText: string; budgetChars: number; conceptTitles?: Record<string, string> },
): ExcerptCandidate[] {
  const words = keywords(opts.recentText);
  const titleHits = new Set(
    Object.entries(opts.conceptTitles ?? {})
      .filter(([, title]) => overlap(keywords(title), words) > 0)
      .map(([id]) => id),
  );
  const focus = new Set(opts.focusConceptIds);

  const scored = chunks.map((c, i) => {
    const isFocus = c.conceptIds.some((id) => focus.has(id));
    const mentioned = c.conceptIds.some((id) => titleHits.has(id));
    const score = (isFocus ? 1000 : 0) + (mentioned ? 50 : 0) + overlap(keywords(c.text), words);
    return { c, score, i };
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);

  const out: ExcerptCandidate[] = [];
  let used = 0;
  for (const { c, score } of scored) {
    if (score <= 0 && out.length) break;
    if (used + c.text.length > opts.budgetChars) continue;
    out.push(c);
    used += c.text.length;
  }
  return out;
}
