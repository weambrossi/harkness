import "server-only";
import { eq, inArray } from "drizzle-orm";
import { conceptSources, conceptStrength, materialChunks, questions, reports, sessions } from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";
import { AiJobError, runJob } from "@/lib/server/ai/run";
import { MissingEnvError } from "@/lib/server/env";
import { SCORE_INSTRUCTIONS, ScoreSessionSchema, scorePrompt } from "@/lib/server/ai/prompts/score";
import { loadBundle } from "@/lib/server/session/store";
import { background, isQueued, serialize } from "@/lib/server/queue";
import { replay } from "@/lib/session/machine";
import { coverageScore, overallScore, resolvingScore } from "@/lib/scoring/metrics";

const EXCERPT_BUDGET_CHARS = 120_000;
const MAX_OUTPUT_TOKENS = 16_000;
/** Most failures clear up by themselves in seconds, so wait and try again before telling the Teacher. */
const RETRY_DELAYS_MS = [3_000, 8_000, 20_000];

/** Why the report is on hold, in words the Teacher can act on. */
function failureMessage(error: unknown): string {
  if (error instanceof MissingEnvError) return "Add your OpenRouter key to .env.local to score sessions.";
  if (error instanceof AiJobError) {
    if (error.kind === "credits") return "Your OpenRouter balance is too low to grade this class. Top it up, then score it here.";
    if (error.kind === "timeout") return "The grader is taking far too long to answer right now. Give it a few minutes, then score it here.";
    if (error.kind === "provider") return "The grader couldn't be reached. Check your connection, then score it here.";
  }
  return "The grader's answer came back garbled. Scoring it again usually sorts that out.";
}

function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function setStatus(sessionId: string, status: "scoring" | "scored" | "scoring_failed", error: string | null, db: Db) {
  db.update(sessions).set({ status, scoringError: error }).where(eq(sessions.id, sessionId)).run();
}

/** Retries a failed model call after each delay. A missing key won't fix itself, so it isn't retried. */
async function withRetries<T>(delaysMs: readonly number[], run: () => Promise<T>): Promise<T> {
  for (const delay of delaysMs) {
    try {
      return await run();
    } catch (error) {
      if (!(error instanceof AiJobError)) throw error;
      console.warn(`[scoreSession] ${error.kind}, trying again in ${delay} ms`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return run();
}

/**
 * A6: score an ended session and write the report (TASKS T5.1).
 * Always one at a time per session, so a retry and a background run can't both write.
 */
export function scoreSession(sessionId: string, db: Db = getDb(), retryDelaysMs: readonly number[] = RETRY_DELAYS_MS): Promise<void> {
  return serialize(`score:${sessionId}`, () => runScoring(sessionId, db, retryDelaysMs));
}

async function runScoring(sessionId: string, db: Db, retryDelaysMs: readonly number[]): Promise<void> {
  const bundle = loadBundle(sessionId, db);
  if (!bundle) return;
  const { session } = bundle;
  if (session.status === "live") return;
  if (db.select({ id: reports.id }).from(reports).where(eq(reports.sessionId, sessionId)).get()) {
    setStatus(sessionId, "scored", null, db);
    return;
  }
  setStatus(sessionId, "scoring", null, db);

  try {
    const state = replay(bundle.events);
    const students = new Map(bundle.students.map((s) => [s.studentId, s.snapshot]));
    const concepts = bundle.concepts.map((c) => ({ id: c.conceptId, title: c.snapshot.title, subtopics: c.snapshot.subtopics }));

    // Material excerpts for in-scope concepts (Guided: chosen; Open: all).
    const sources = concepts.length
      ? db.select().from(conceptSources).where(inArray(conceptSources.conceptId, concepts.map((c) => c.id))).all()
      : [];
    const chunkIds = [...new Set(sources.map((s) => s.chunkId))];
    const chunkRows = chunkIds.length
      ? db.select({ id: materialChunks.id, text: materialChunks.text }).from(materialChunks).where(inArray(materialChunks.id, chunkIds)).all()
      : db.select({ id: materialChunks.id, text: materialChunks.text }).from(materialChunks).where(eq(materialChunks.classroomId, session.classroomId)).all();
    const excerpts: { id: string; text: string }[] = [];
    let used = 0;
    for (const r of chunkRows) {
      if (used + r.text.length > EXCERPT_BUDGET_CHARS) break;
      excerpts.push(r);
      used += r.text.length;
    }

    const asked = Object.values(state.questions).filter((q) => q.calledOnAt != null);
    const { output, model } = await withRetries(retryDelaysMs, () => runJob({
      job: "scoreSession",
      tier: "strong",
      schema: ScoreSessionSchema,
      instructions: SCORE_INSTRUCTIONS,
      prompt: scorePrompt({
        mode: session.mode,
        concepts,
        transcript: state.transcript.map((t) => ({
          eventId: t.eventId,
          clock: clock(t.at - state.startedAt),
          speaker: t.speaker === "teacher" ? "Teacher" : students.get(t.speaker.studentId)?.name ?? "Student",
          text: t.text,
        })),
        questions: asked.map((q) => ({
          id: q.id,
          studentName: students.get(q.studentId)?.name ?? "Student",
          knowledgeLevel: students.get(q.studentId)?.knowledgeLevel ?? 50,
          text: q.text,
          answer: q.answer,
          status: q.status,
          liveResolved: q.resolved ?? null,
        })),
        excerpts,
        students: bundle.students.map((s) => ({ name: s.snapshot.name, knowledgeLevel: s.snapshot.knowledgeLevel })),
      }),
      timeoutMs: 240_000,
      temperature: 0.2,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    }));

    // Keep only references the model got right.
    const conceptIds = new Set(concepts.map((c) => c.id));
    const validChunks = new Set(excerpts.map((e) => e.id));
    const teacherEvents = new Set(state.transcript.filter((t) => t.speaker === "teacher").map((t) => t.eventId));
    const askedIds = new Set(asked.map((q) => q.id));
    const chunksOk = (ids: string[]) => ids.filter((id) => validChunks.has(id));

    const questionScores = new Map(output.questions.filter((q) => askedIds.has(q.questionId)).map((q) => [q.questionId, q]));
    // Unanswered or unscored asked questions count as 0.
    const scored = asked.map((q) => ({ id: q.id, score: q.answer == null ? 0 : questionScores.get(q.id)?.score ?? 0 }));
    const ignoredCount = Object.values(state.questions).filter((q) => q.calledOnAt == null).length;

    const touched = output.coverage.touchedConceptIds.filter((id) => conceptIds.has(id));
    const coverage = coverageScore(
      session.mode,
      concepts.map((c) => ({ conceptId: c.id, subtopicIds: c.subtopics.map((s) => s.id) })),
      output.coverage.subtopics.filter((s) => conceptIds.has(s.conceptId)),
      touched,
    );
    const accuracy = Math.round(output.accuracy.score);
    const clarity = Math.round(output.clarity.score);
    const resolving = resolvingScore(scored, ignoredCount);
    const overall = overallScore({ accuracy, coverage, resolving, clarity });

    const strengthScope = new Set(session.mode === "guided" ? [...conceptIds] : touched);

    db.transaction((tx) => {
      tx.insert(reports)
        .values({
          sessionId,
          overall,
          accuracy,
          coverage,
          resolving: resolving ?? -1,
          clarity,
          clarityNotes: output.clarity.notes,
          coverageDetail: output.coverage.subtopics.filter((s) => conceptIds.has(s.conceptId)),
          gaps: output.coverage.gaps
            .filter((g) => conceptIds.has(g.conceptId) && (session.mode === "guided" || touched.includes(g.conceptId)))
            .map((g) => ({ ...g, chunkIds: chunksOk(g.chunkIds) })),
          mistakes: output.accuracy.mistakes.map((m) => ({
            ...m,
            eventId: teacherEvents.has(m.eventId) ? m.eventId : "",
            chunkIds: chunksOk(m.chunkIds),
          })),
          model,
        })
        .run();
      for (const q of asked) {
        const s = questionScores.get(q.id);
        tx.update(questions)
          .set({
            finalScore: q.answer == null ? 0 : s?.score != null ? Math.round(s.score) : 0,
            finalFeedback: s?.couldBeClearer ?? (q.answer == null ? "This question was never answered." : null),
          })
          .where(eq(questions.id, q.id))
          .run();
      }
      for (const c of output.conceptStrength) {
        if (!strengthScope.has(c.conceptId)) continue;
        tx.insert(conceptStrength)
          .values({
            classroomId: session.classroomId,
            conceptId: c.conceptId,
            sessionId,
            rating: c.rating,
            explainedScore: Math.round(c.explainedScore),
            questionsScore: c.questionsScore != null ? Math.round(c.questionsScore) : null,
            rationale: c.rationale,
          })
          .run();
      }
      tx.update(sessions).set({ status: "scored", scoringError: null }).where(eq(sessions.id, sessionId)).run();
    });
  } catch (error) {
    console.error("[scoreSession]", error);
    setStatus(sessionId, "scoring_failed", failureMessage(error), db);
  }
}

/** Start scoring in the background (never twice at once for a session). */
export function queueScoring(sessionId: string, db?: Db) {
  const key = `score:${sessionId}`;
  if (isQueued(key)) return;
  background("score", () => scoreSession(sessionId, db));
}
