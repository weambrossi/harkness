/**
 * Classroom progress (SPEC §5 "Classroom progress").
 * Concept strength across sessions is open question #14; interim rule:
 * a recency-weighted average of each session's per-concept score (newest
 * counts most, each older session half as much), mapped to strong ≥ 70,
 * okay ≥ 45, weak below. Concepts never taught are "not taught", not weak.
 */
export type StrengthRow = {
  conceptId: string;
  sessionStartedAt: number;
  explainedScore: number;
  questionsScore: number | null;
};

export type Rating = "strong" | "okay" | "weak";
export type ConceptProgress = { conceptId: string; rating: Rating | "untaught"; score: number | null; sessions: number };

export const STRONG_AT = 70;
export const OKAY_AT = 45;

export function sessionScore(r: Pick<StrengthRow, "explainedScore" | "questionsScore">): number {
  return r.questionsScore == null ? r.explainedScore : (r.explainedScore + r.questionsScore) / 2;
}

export function ratingFor(score: number): Rating {
  if (score >= STRONG_AT) return "strong";
  if (score >= OKAY_AT) return "okay";
  return "weak";
}

export function conceptProgress(conceptIds: string[], rows: StrengthRow[]): ConceptProgress[] {
  return conceptIds.map((conceptId) => {
    const mine = rows.filter((r) => r.conceptId === conceptId).sort((a, b) => b.sessionStartedAt - a.sessionStartedAt);
    if (!mine.length) return { conceptId, rating: "untaught", score: null, sessions: 0 };
    let sum = 0;
    let weight = 0;
    mine.forEach((r, i) => {
      const w = 0.5 ** i;
      sum += sessionScore(r) * w;
      weight += w;
    });
    const score = Math.round(sum / weight);
    return { conceptId, rating: ratingFor(score), score, sessions: mine.length };
  });
}

export type TrendPoint = { sessionId: string; at: number; value: number };

/** Per-metric series over scored sessions, oldest first; null metrics are skipped. */
export function metricTrends<M extends string>(
  reports: ({ sessionId: string; at: number } & Record<M, number | null>)[],
  metrics: M[],
): Record<M, TrendPoint[]> {
  const sorted = [...reports].sort((a, b) => a.at - b.at);
  return Object.fromEntries(
    metrics.map((m) => [
      m,
      sorted.filter((r) => r[m] != null).map((r) => ({ sessionId: r.sessionId, at: r.at, value: r[m] as number })),
    ]),
  ) as Record<M, TrendPoint[]>;
}
