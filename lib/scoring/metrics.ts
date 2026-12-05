/**
 * Scoring math (SPEC §5). The strong model judges; this code computes the
 * numbers, so the weights and coverage rules are exact and tested.
 * All scores are 0–100 (display scale: open question #11).
 */
export const WEIGHTS = { accuracy: 0.3, coverage: 0.25, resolving: 0.3, clarity: 0.15 } as const;
export type Metric = keyof typeof WEIGHTS;

export type CoverageItem = { conceptId: string; subtopicId: string; explained: 0 | 0.5 | 1 };

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/**
 * Coverage by mode (SPEC §5 "Coverage by mode").
 * - Guided: every subtopic of the chosen concepts counts.
 * - Open: only concepts the Teacher touched count, including their unexplained
 *   subtopics; untouched concepts never count against them.
 * `inScope` lists the (concept, subtopic) pairs; items the model didn't rate count as 0.
 */
export function coverageScore(
  mode: "guided" | "open",
  inScope: { conceptId: string; subtopicIds: string[] }[],
  items: CoverageItem[],
  touchedConceptIds: string[],
): number {
  const touched = new Set(touchedConceptIds);
  const concepts = mode === "guided" ? inScope : inScope.filter((c) => touched.has(c.conceptId));
  const rated = new Map(items.map((i) => [`${i.conceptId}:${i.subtopicId}`, i.explained]));
  const keys = concepts.flatMap((c) => (c.subtopicIds.length ? c.subtopicIds : [c.conceptId]).map((s) => `${c.conceptId}:${s}`));
  if (!keys.length) return 0;
  const total = keys.reduce((sum, k) => sum + (rated.get(k) ?? 0), 0);
  return clamp((total / keys.length) * 100);
}

/**
 * Resolving confusion (open question #13, interim):
 * - the mean score of every question the Teacher was asked (called on);
 * - if hands went up but none were ever called on → 0;
 * - if no hand ever went up → null, and the overall reweights the other metrics.
 */
export function resolvingScore(asked: { score: number }[], raisedCount: number): number | null {
  if (asked.length) return clamp(asked.reduce((n, q) => n + q.score, 0) / asked.length);
  return raisedCount > 0 ? 0 : null;
}

/** Weighted overall; metrics that are null are left out and the rest reweighted. */
export function overallScore(scores: Record<Metric, number | null>): number {
  let sum = 0;
  let weight = 0;
  for (const m of Object.keys(WEIGHTS) as Metric[]) {
    const v = scores[m];
    if (v == null) continue;
    sum += v * WEIGHTS[m];
    weight += WEIGHTS[m];
  }
  return weight ? clamp(sum / weight) : 0;
}

export const METRIC_LABELS: Record<Metric, { label: string; blurb: string }> = {
  accuracy: { label: "Accuracy", blurb: "Did you say anything that contradicts the material?" },
  coverage: { label: "Coverage", blurb: "How completely you explained what was in scope." },
  resolving: { label: "Resolving confusion", blurb: "Did your answers actually clear up students' questions?" },
  clarity: { label: "Clarity", blurb: "Could a student at their level follow you?" },
};
