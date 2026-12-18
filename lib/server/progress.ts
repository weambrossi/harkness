import "server-only";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { conceptStrength, reports, sessionConcepts, sessions } from "@/db/schema";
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
      sessionId: s.sessionId,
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
  const overallBySession = new Map(reportRows.map(({ r }) => [r.sessionId, r.overall]));

  // Open sessions list every concept as a candidate, so only Guided ones (with a position) say what was taught.
  const pendingRows = db
    .select({ conceptId: sessionConcepts.conceptId, startedAt: sessions.startedAt })
    .from(sessionConcepts)
    .innerJoin(sessions, eq(sessions.id, sessionConcepts.sessionId))
    .where(
      and(
        eq(sessions.classroomId, classroomId),
        inArray(sessions.status, ["ended", "scoring"]),
        isNotNull(sessionConcepts.position),
      ),
    )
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
      const latest = strengthRows
        .filter((r) => r.conceptId === c.id)
        .reduce<(typeof strengthRows)[number] | null>((a, r) => (a && a.sessionStartedAt >= r.sessionStartedAt ? a : r), null);
      const pending = pendingRows.filter((r) => r.conceptId === c.id).map((r) => r.startedAt.getTime());
      return {
        id: c.id,
        title: c.title,
        ...progress[i],
        lastTaughtAt: latest ? new Date(latest.sessionStartedAt) : null,
        /** The newest scored session that taught it, with that whole session's score. */
        latestSession: latest ? { id: latest.sessionId, overall: overallBySession.get(latest.sessionId) ?? null } : null,
        /** Start of the newest session that taught it and is still being scored. */
        scoringSince: pending.length ? new Date(Math.max(...pending)) : null,
      };
    }),
    taught: progress.filter((p) => p.rating !== "untaught").length,
    total: concepts.length,
    sessionCount: reportRows.length,
    trends,
  };
}
