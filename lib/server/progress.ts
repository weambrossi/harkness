import "server-only";
import { and, eq } from "drizzle-orm";
import { conceptStrength, reports, sessions } from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";
import { listConcepts } from "@/lib/server/concepts/queries";
import { conceptProgress, metricTrends } from "@/lib/scoring/strength";
import type { Metric } from "@/lib/scoring/metrics";

/** Everything the Progress tab shows (TASKS T8.1). Deleted concepts are excluded. */
export function classroomProgress(classroomId: string, db: Db = getDb()) {
  const concepts = listConcepts(classroomId, db);
  const strengthRows = db
    .select({ s: conceptStrength, startedAt: sessions.startedAt })
    .from(conceptStrength)
    .innerJoin(sessions, eq(sessions.id, conceptStrength.sessionId))
    .where(eq(conceptStrength.classroomId, classroomId))
    .all()
    .map(({ s, startedAt }) => ({
      conceptId: s.conceptId,
      sessionStartedAt: startedAt.getTime(),
      explainedScore: s.explainedScore,
      questionsScore: s.questionsScore,
    }));

  const progress = conceptProgress(
    concepts.map((c) => c.id),
    strengthRows,
  );

  const reportRows = db
    .select({ r: reports, startedAt: sessions.startedAt })
    .from(reports)
    .innerJoin(sessions, eq(sessions.id, reports.sessionId))
    .where(and(eq(sessions.classroomId, classroomId), eq(sessions.status, "scored")))
    .all();
  const metrics: Metric[] = ["accuracy", "coverage", "resolving", "clarity"];
  const trends = metricTrends(
    reportRows.map(({ r, startedAt }) => ({
      sessionId: r.sessionId,
      at: startedAt.getTime(),
      accuracy: r.accuracy,
      coverage: r.coverage,
      resolving: r.resolving < 0 ? null : r.resolving,
      clarity: r.clarity,
    })),
    metrics,
  );

  return {
    concepts: concepts.map((c, i) => {
      const taughtAt = strengthRows.filter((r) => r.conceptId === c.id).map((r) => r.sessionStartedAt);
      return { id: c.id, title: c.title, ...progress[i], lastTaughtAt: taughtAt.length ? new Date(Math.max(...taughtAt)) : null };
    }),
    taught: progress.filter((p) => p.rating !== "untaught").length,
    total: concepts.length,
    sessionCount: reportRows.length,
    trends,
  };
}
