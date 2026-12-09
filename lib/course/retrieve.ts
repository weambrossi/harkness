/**
 * Picks the course passages the examiner reads on each turn.
 *
 * The whole corpus (~700k tokens) is too big to send every turn, so each turn
 * gets the passages most relevant to the item being discussed: ranked by
 * TF-IDF keyword overlap with the item and the recent conversation, limited to
 * the item's readings when it has any, within a character budget.
 */
export type Passage = { id: string; readingId: string; label: string; text: string };

const STOP = new Set(
  (
    "the a an and or but of to in on at for with is are was were be been it this that these those as by from into about can will would " +
    "should could not no yes you we they he she i so if then than there their its our your his her him them what which who whom when " +
    "where why how all any each other some such only own same too very just also more most much many one may might must shall upon unto " +
    "have has had do does did done being i'm it's don't think really like know thing things say said says way well because"
  ).split(" "),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map(stem);
}

/** Very light stemming so "virtues"/"virtue" and "ruled"/"rule" match. */
function stem(w: string): string {
  if (w.length > 5 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && w.endsWith("es") && !w.endsWith("ses")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  if (w.length > 5 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 6 && w.endsWith("ing")) return w.slice(0, -3);
  return w;
}

export type PassageIndex = {
  passages: Passage[];
  terms: Map<string, number>[];
  idf: Map<string, number>;
};

export function buildIndex(passages: Passage[]): PassageIndex {
  const terms = passages.map((p) => {
    const tf = new Map<string, number>();
    for (const t of tokenize(p.text)) tf.set(t, (tf.get(t) ?? 0) + 1);
    return tf;
  });
  const df = new Map<string, number>();
  for (const tf of terms) for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const n = passages.length || 1;
  const idf = new Map<string, number>();
  for (const [t, d] of df) idf.set(t, Math.log(1 + n / d));
  return { passages, terms, idf };
}

export function retrieve(
  index: PassageIndex,
  opts: {
    query: string;
    /** Limit to these readings (empty = whole course). */
    readingIds?: string[];
    budgetChars: number;
    /** Passages always included first (e.g. a reading's opening), if they fit. */
    pinFirstOf?: string[];
  },
): Passage[] {
  const allowed = opts.readingIds?.length ? new Set(opts.readingIds) : null;
  const q = new Map<string, number>();
  for (const t of tokenize(opts.query)) q.set(t, (q.get(t) ?? 0) + 1);

  const scored: { i: number; score: number }[] = [];
  index.passages.forEach((p, i) => {
    if (allowed && !allowed.has(p.readingId)) return;
    const tf = index.terms[i];
    let score = 0;
    for (const [t, qn] of q) {
      const n = tf.get(t);
      if (n) score += (1 + Math.log(n)) * (index.idf.get(t) ?? 0) * Math.min(qn, 3);
    }
    scored.push({ i, score });
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);

  const out: Passage[] = [];
  const taken = new Set<number>();
  let used = 0;
  const take = (i: number) => {
    const p = index.passages[i];
    if (taken.has(i) || used + p.text.length > opts.budgetChars) return;
    taken.add(i);
    out.push(p);
    used += p.text.length;
  };

  for (const readingId of opts.pinFirstOf ?? []) {
    const first = index.passages.findIndex((p) => p.readingId === readingId);
    if (first >= 0) take(first);
  }
  for (const { i, score } of scored) {
    // Without any keyword hits, fall back to reading order (still within the item's readings).
    if (score <= 0 && !allowed) break;
    take(i);
  }
  // Present in reading order, so the examiner sees the text as it runs.
  return out.sort((a, b) => index.passages.indexOf(a) - index.passages.indexOf(b));
}
