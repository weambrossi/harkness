import "server-only";
import { and, eq, inArray, max } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { conceptSources, materialChunks, sessionEvents, sessions } from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";
import { getClassroom } from "@/lib/server/classrooms";
import { runJob } from "@/lib/server/ai/run";
import { CLASS_REVIEW_INSTRUCTIONS, ClassReviewSchema, JUDGE_INSTRUCTIONS, JudgeAnswerSchema, classReviewPrompt, judgePrompt } from "@/lib/server/ai/prompts/live";
import { agentExcerpts } from "@/lib/server/material/notes";
import { isQueued, serialize } from "@/lib/server/queue";
import {
  askedCountByStudent,
  eligibleFollowUps,
  expiredHands,
  isNaturalBreak,
  openQuestionFor,
  raisedQuestions,
  replay,
  reraisableQuestions,
  timerIsDue,
  unreviewedUtterances,
  validateAction,
  type LiveState,
} from "@/lib/session/machine";
import { chooseHands } from "@/lib/session/handRaisePolicy";
import { matchDraft } from "@/lib/session/drafts";
import { pickExcerpts, type ExcerptCandidate } from "@/lib/session/excerpts";
import { TUNING, handTuning } from "@/lib/session/tuning";
import type { LiveAction, NewEvent, SessionEvent } from "@/lib/session/types";
import { appendEvents, loadBundle, loadEvents, type SessionBundle } from "./store";
import { onSessionEnded } from "./hooks";

export type LiveDeps = { db?: Db; rng?: () => number; now?: () => number };

type Ctx = { db: Db; rng: () => number; now: () => number };

const withDefaults = (d: LiveDeps = {}): Ctx => ({ db: d.db ?? getDb(), rng: d.rng ?? Math.random, now: d.now ?? Date.now });

export class LiveActionError extends Error {
  constructor(message: string, public readonly status = 409) {
    super(message);
  }
}

function stateOf(sessionId: string, db: Db): { bundle: SessionBundle; state: LiveState } {
  const bundle = loadBundle(sessionId, db);
  if (!bundle) throw new LiveActionError("Session not found", 404);
  return { bundle, state: replay(bundle.events) };
}

/**
 * Hands past 45 s go down, the timer reaches zero, and a parked question's hand
 * goes back up at a natural break, whenever we next look.
 */
function housekeeping(sessionId: string, state: LiveState, ctx: Ctx): NewEvent[] {
  if (state.ended) return [];
  const now = ctx.now();
  const out: NewEvent[] = expiredHands(state, now).map((q) => ({
    type: "hand_lowered" as const,
    at: Math.min(now, q.raisedAt + TUNING.HAND_EXPIRY_MS),
    payload: { questionId: q.id, reason: "expired" as const },
  }));
  if (timerIsDue(state, now)) out.push({ type: "timer_zero", at: state.timerEndsAt, payload: {} });
  // Only re-raise once nothing else is pending this round (expiries count as a change).
  if (!out.length) {
    for (const q of reraisableQuestions(state, now)) out.push({ type: "hand_reraised", at: now, payload: { questionId: q.id } });
  }
  if (out.length) appendEvents(sessionId, out, ctx.db);
  return out;
}

/**
 * Handle one Teacher action. Returns every event after `afterSeq` (including
 * those other concurrent requests appended), so the client stays in sync.
 */
export async function handleAction(sessionId: string, action: LiveAction, afterSeq: number, deps?: LiveDeps): Promise<SessionEvent[]> {
  const ctx = withDefaults(deps);
  let { bundle, state } = stateOf(sessionId, ctx.db);
  if (housekeeping(sessionId, state, ctx).length) ({ bundle, state } = stateOf(sessionId, ctx.db));

  const error = validateAction(state, action);
  if (error) {
    if (action.type === "expire" || action.type === "tick") return loadEvents(sessionId, afterSeq, ctx.db);
    throw new LiveActionError(error);
  }
  const now = ctx.now();

  switch (action.type) {
    case "teach":
      appendEvents(sessionId, [{ type: "teacher_utterance", at: now, payload: { text: action.text.trim(), input: action.input, role: "teaching" } }], ctx.db);
      await runReview(sessionId, ctx);
      break;

    case "answer":
      appendEvents(
        sessionId,
        [{ type: "teacher_utterance", at: now, payload: { text: action.text.trim(), input: action.input, role: "answer", questionId: action.questionId } }],
        ctx.db,
      );
      await Promise.all([runJudge(sessionId, action.questionId, ctx), runReview(sessionId, ctx)]);
      break;

    case "call_on": {
      const q = state.questions[action.questionId];
      appendEvents(
        sessionId,
        [
          { type: "called_on", at: now, payload: { questionId: q.id, via: action.via } },
          { type: "student_spoke", at: now, payload: { questionId: q.id, text: q.text } },
        ],
        ctx.db,
      );
      break;
    }

    case "expire":
      // Already handled by housekeeping if due; a client that's early is ignored.
      break;

    case "defer":
      appendEvents(sessionId, [{ type: "question_deferred", at: now, payload: { questionId: action.questionId } }], ctx.db);
      break;

    case "concept":
      appendEvents(
        sessionId,
        [{ type: "concept_changed", at: now, payload: { index: action.index, conceptId: state.conceptIds[action.index] } }],
        ctx.db,
      );
      break;

    case "tick":
      break;

    case "end":
      appendEvents(sessionId, [{ type: "session_ended", at: now, payload: {} }], ctx.db);
      drafts.delete(sessionId);
      onSessionEnded(sessionId, ctx.db);
      break;
  }

  void bundle;
  return loadEvents(sessionId, afterSeq, ctx.db);
}

/* ───────────── Excerpts ───────────── */

const chunkCache = new Map<string, { at: number; chunks: ExcerptCandidate[] }>();

function sessionChunks(bundle: SessionBundle, db: Db): ExcerptCandidate[] {
  const cached = chunkCache.get(bundle.session.id);
  if (cached && Date.now() - cached.at < 5 * 60_000) return cached.chunks;
  const conceptIds = bundle.concepts.map((c) => c.conceptId);
  const sources = conceptIds.length
    ? db.select().from(conceptSources).where(inArray(conceptSources.conceptId, conceptIds)).all()
    : [];
  const chunkIds = [...new Set(sources.map((s) => s.chunkId))];
  const all = () =>
    db.select({ id: materialChunks.id }).from(materialChunks).where(eq(materialChunks.classroomId, bundle.session.classroomId)).all().map((r) => r.id);
  const chunks = agentExcerpts(chunkIds.length ? chunkIds : all(), db).map((e) => ({
    id: e.id,
    text: e.text,
    conceptIds: [...new Set(sources.filter((s) => e.chunkIds.includes(s.chunkId)).map((s) => s.conceptId))],
  }));
  chunkCache.set(bundle.session.id, { at: Date.now(), chunks });
  return chunks;
}

function excerptsFor(bundle: SessionBundle, state: LiveState, recentText: string, focus: string[], db: Db) {
  return pickExcerpts(sessionChunks(bundle, db), {
    focusConceptIds: focus,
    recentText,
    budgetChars: TUNING.EXCERPT_BUDGET_CHARS,
    conceptTitles: Object.fromEntries(bundle.concepts.map((c) => [c.conceptId, c.snapshot.title])),
  });
}

function transcriptWindow(bundle: SessionBundle, state: LiveState, beforeSeq: number): string {
  const names = new Map(bundle.students.map((s) => [s.studentId, s.snapshot.name]));
  const lines = state.transcript
    .filter((t) => t.seq < beforeSeq)
    .map((t) =>
      t.speaker === "teacher"
        ? `Teacher${t.role === "answer" ? " (answering)" : ""}: ${t.text}`
        : `${names.get(t.speaker.studentId) ?? "Student"} (asks) [${t.questionId}]: ${t.text}`,
    );
  let out = "";
  for (let i = lines.length - 1; i >= 0; i--) {
    if (out.length + lines[i].length > TUNING.TRANSCRIPT_WINDOW_CHARS) break;
    out = lines[i] + "\n" + out;
  }
  return out.trim();
}

/* ───────────── A4 · Class review ───────────── */

/** One review model call over `text`. `beforeSeq` is where the new words start; `earlier` is part of the same breath, already reviewed. */
function askClass(bundle: SessionBundle, state: LiveState, said: { text: string; beforeSeq: number; earlier?: string }, ctx: Ctx) {
  const classroom = getClassroom(bundle.session.classroomId, ctx.db);
  const current = state.mode === "guided" ? bundle.concepts[state.conceptIndex] : undefined;
  const handState = (studentId: string): "idle" | "raised" | "called_on" => {
    const q = openQuestionFor(state, studentId);
    if (!q) return "idle";
    return q.status === "raised" ? "raised" : "called_on";
  };
  return runJob({
    job: "classReview",
    tier: "fast",
    schema: ClassReviewSchema,
    instructions: CLASS_REVIEW_INSTRUCTIONS,
    prompt: classReviewPrompt({
      classroomName: classroom?.name ?? "Class",
      mode: state.mode,
      currentConcept: current
        ? { id: current.conceptId, title: current.snapshot.title, subtopics: current.snapshot.subtopics.map((s) => s.title) }
        : undefined,
      concepts: bundle.concepts.map((c) => ({ id: c.conceptId, title: c.snapshot.title })),
      students: bundle.students.map((s) => ({
        id: s.studentId,
        name: s.snapshot.name,
        persona: s.snapshot.persona,
        knowledgeLevel: s.snapshot.knowledgeLevel,
        digest: s.snapshot.digest,
        handState: handState(s.studentId),
      })),
      excerpts: excerptsFor(bundle, state, said.text, current ? [current.conceptId] : [], ctx.db),
      recentTranscript: [transcriptWindow(bundle, state, said.beforeSeq), said.earlier && `Teacher: ${said.earlier}`].filter(Boolean).join("\n"),
      newTeacherText: said.text,
      pendingFollowUps: eligibleFollowUps(state, said.beforeSeq).map((f) => ({
        questionId: f.parentQuestionId,
        studentId: f.studentId,
        original: state.questions[f.parentQuestionId]?.text ?? "",
        stillConfusedAbout: f.stillConfusedAbout,
      })),
      naturalBreak: isNaturalBreak(state),
    }),
    timeoutMs: TUNING.REVIEW_TIMEOUT_MS,
    // Thinking first took 5-6 s with real briefs, often past the timeout.
    effort: "none",
    temperature: 0.7,
  });
}

type ReviewResult = Awaited<ReturnType<typeof askClass>>;
type Draft = { text: string; conceptIndex: number; done: boolean; result: Promise<ReviewResult | null> };

/** Reviews started from live captions, newest last. Only a head start: never saved, and dropped once the real words arrive. */
const drafts = new Map<string, Draft[]>();
const MAX_DRAFTS = 3;

/**
 * Starts reviewing what the Teacher is saying before they finish, so hands can
 * go up as soon as they pause. Resolves when the model has answered.
 */
export async function draftReview(sessionId: string, text: string, deps?: LiveDeps): Promise<void> {
  const ctx = withDefaults(deps);
  const { bundle, state } = stateOf(sessionId, ctx.db);
  if (state.ended || state.calledOn || state.timerZero || timerIsDue(state, ctx.now())) return;
  // Words a running review is already covering don't belong to this draft.
  const waiting = isQueued(`review:${sessionId}`) ? [] : unreviewedUtterances(state);
  const fullText = [...waiting.map((u) => u.text), text.trim()].join("\n");
  const draft: Draft = {
    text: fullText,
    conceptIndex: state.conceptIndex,
    done: false,
    result: askClass(bundle, state, { text: fullText, beforeSeq: waiting[0]?.seq ?? state.lastSeq + 1 }, ctx).catch(() => null),
  };
  drafts.set(sessionId, [...(drafts.get(sessionId) ?? []), draft].slice(-MAX_DRAFTS));
  await draft.result;
  draft.done = true;
}

/** The first draft of `text` to come back with an answer, or null if none will. */
async function takeDraft(sessionId: string, conceptIndex: number, text: string) {
  const list = drafts.get(sessionId) ?? [];
  drafts.delete(sessionId);
  const usable = list.filter((d) => d.conceptIndex === conceptIndex).flatMap((d) => {
    const match = matchDraft(d.text, text);
    return match ? [{ ...match, draft: d }] : [];
  });
  const done = usable.filter((u) => u.draft.done);
  // Of those already answered take the fullest; otherwise whichever is quickest.
  const answered = (await Promise.all(done.map(async (u) => ({ ...u, review: await u.draft.result }))))
    .filter((u) => u.review)
    .sort((x, y) => y.coverage - x.coverage)[0];
  if (answered?.review) return { ...answered, review: answered.review };
  return Promise.any(
    usable.map(async (u) => {
      const review = await u.draft.result;
      if (!review) throw new Error("draft failed");
      return { ...u, review };
    }),
  ).catch(() => null);
}

function runReview(sessionId: string, ctx: Ctx): Promise<void> {
  return serialize(`review:${sessionId}`, async () => {
    const { bundle, state } = stateOf(sessionId, ctx.db);
    if (state.ended) return;
    // After timer zero the review only runs to phrase queued follow-ups.
    const afterZero = state.timerZero || timerIsDue(state, ctx.now());
    if (afterZero && !state.pendingFollowUps.length) return;
    const pending = unreviewedUtterances(state);
    if (!pending.length) return;
    const newText = pending.map((p) => p.text).join("\n");
    const beforeSeq = pending[0].seq;

    const started = ctx.now();
    const draft = await takeDraft(sessionId, state.conceptIndex, newText);
    if (!draft) {
      await finishReview(sessionId, bundle, state, pending, started, askClass(bundle, state, { text: newText, beforeSeq }, ctx), ctx);
      return;
    }
    await finishReview(sessionId, bundle, state, pending, started, Promise.resolve(draft.review), ctx);
    // The draft may have stopped short of the end, so the class still has to hear the rest.
    if (!draft.tail) return;
    const fresh = stateOf(sessionId, ctx.db).state;
    if (fresh.ended) return;
    await finishReview(sessionId, bundle, fresh, pending, ctx.now(), askClass(bundle, fresh, { text: draft.tail, beforeSeq, earlier: draft.covered }, ctx), ctx);
  });
}

/** Waits for a review, decides whose hands go up, and saves both. */
async function finishReview(
  sessionId: string,
  bundle: SessionBundle,
  state: LiveState,
  pending: LiveState["transcript"],
  started: number,
  review: Promise<ReviewResult>,
  ctx: Ctx,
): Promise<void> {
  let output: ReviewResult["output"] = { issues: [], candidates: [], topicEnded: false };
  let model = "";
  let errorKind: string | undefined;
  try {
    const res = await review;
    output = res.output;
    model = res.model;
  } catch (error) {
    errorKind = error instanceof Error ? error.message : "error";
    console.error("[classReview]", error);
  }

  const currentConceptId = state.mode === "guided" ? bundle.concepts[state.conceptIndex]?.conceptId : undefined;

  // Re-read: hands may have changed while the model was thinking.
  const fresh = stateOf(sessionId, ctx.db).state;
  const sessionConceptIds = new Set(bundle.concepts.map((c) => c.conceptId));
  const busy = new Set(
    bundle.students.map((s) => s.studentId).filter((id) => openQuestionFor(fresh, id) != null),
  );
  const pendingIds = new Set(fresh.pendingFollowUps.map((f) => f.studentId));
  const eligibleIds = new Set(eligibleFollowUps(fresh, pending[0].seq).map((f) => f.studentId));
  const chosen = fresh.ended
    ? []
    : chooseHands(output.candidates, {
          timerZero: fresh.timerZero || timerIsDue(fresh, ctx.now()),
          studentIds: bundle.students.map((s) => s.studentId),
          busyStudentIds: busy,
          followUpStudentIds: isNaturalBreak(fresh) ? eligibleIds : new Set(),
          pendingFollowUpStudentIds: pendingIds,
          raisedCount: raisedQuestions(fresh).length,
          askedCountByStudent: askedCountByStudent(fresh),
          tuning: handTuning(fresh.energy),
          rng: ctx.rng,
        });

  const now = ctx.now();
  const raised: NewEvent[] = chosen.map((c) => {
    const parent = c.trigger === "follow_up" ? fresh.pendingFollowUps.find((f) => f.studentId === c.studentId)?.parentQuestionId : undefined;
    return {
      type: "hand_raised" as const,
      at: now,
      payload: {
        questionId: createId(),
        studentId: c.studentId,
        trigger: c.trigger,
        isHint: c.isHint,
        text: c.question.trim(),
        conceptId: c.conceptId && sessionConceptIds.has(c.conceptId) ? c.conceptId : currentConceptId,
        parentQuestionId: parent,
      },
    };
  });

  appendEvents(
    sessionId,
    [
      {
        type: "review_completed",
        at: now,
        payload: {
          reviewId: createId(),
          coversUpToSeq: pending[pending.length - 1].seq,
          latencyMs: now - started,
          model,
          naturalBreak: isNaturalBreak(state),
          ...(output.topicEnded ? { topicEnded: true } : {}),
          issues: output.issues,
          candidates: output.candidates,
          raisedQuestionIds: raised.map((r) => (r.payload as { questionId: string }).questionId),
          ...(errorKind ? { error: errorKind } : {}),
        },
      },
      ...raised,
    ],
    ctx.db,
  );
}

/* ───────────── A5 · Judge answer ───────────── */

async function runJudge(sessionId: string, questionId: string, ctx: Ctx): Promise<void> {
  const { bundle, state } = stateOf(sessionId, ctx.db);
  const q = state.questions[questionId];
  if (!q || q.answer == null) return;
  const student = bundle.students.find((s) => s.studentId === q.studentId);
  if (!student) return;

  const started = ctx.now();
  let result = { resolved: true, confidence: 0, stillConfusedAbout: undefined as string | undefined, answerContradictsMaterial: false };
  let error: string | undefined;
  try {
    const focus = q.conceptId ? [q.conceptId] : [];
    const { output } = await runJob({
      job: "judgeAnswer",
      tier: "fast",
      schema: JudgeAnswerSchema,
      instructions: JUDGE_INSTRUCTIONS,
      prompt: judgePrompt({
        student: { name: student.snapshot.name, persona: student.snapshot.persona, knowledgeLevel: student.snapshot.knowledgeLevel, digest: student.snapshot.digest },
        question: { text: q.text, isHint: q.isHint },
        answer: q.answer,
        excerpts: excerptsFor(bundle, state, `${q.text}\n${q.answer}`, focus, ctx.db).slice(0, 6),
      }),
      timeoutMs: TUNING.JUDGE_TIMEOUT_MS,
      temperature: 0.2,
    });
    result = { ...output, stillConfusedAbout: output.stillConfusedAbout };
  } catch (e) {
    // Never freeze the class: treat as resolved with zero confidence and log.
    error = e instanceof Error ? e.message : "error";
    console.error("[judgeAnswer]", e);
  }

  const fresh = stateOf(sessionId, ctx.db).state;
  const now = ctx.now();
  const events: NewEvent[] = [
    {
      type: "answer_judged",
      at: now,
      payload: {
        questionId,
        resolved: result.resolved,
        confidence: result.confidence,
        stillConfusedAbout: result.resolved ? undefined : result.stillConfusedAbout || "the answer",
        contradictsMaterial: result.answerContradictsMaterial,
        latencyMs: now - started,
        ...(error ? { error } : {}),
      },
    },
  ];
  // Follow-ups are still queued after timer zero (SPEC §4: everything already in play stays).
  if (!result.resolved && !fresh.ended) {
    events.push({
      type: "follow_up_queued",
      at: now,
      payload: { questionId, studentId: q.studentId, stillConfusedAbout: result.stillConfusedAbout || "the answer" },
    });
  }
  appendEvents(sessionId, events, ctx.db);
}

/* ───────────── Abandoned sessions ───────────── */

/**
 * SPEC §3 "Leaving a session": reopening a live session resumes it, but one
 * untouched for ABANDON_AFTER_MS is ended and scored the next time the app
 * looks (session history, or opening the session). Returns the ids it ended.
 */
export function endAbandonedSessions(opts: { classroomId?: string; sessionId?: string } = {}, deps?: LiveDeps): string[] {
  const ctx = withDefaults(deps);
  const now = ctx.now();
  const filters = [eq(sessions.status, "live")];
  if (opts.classroomId) filters.push(eq(sessions.classroomId, opts.classroomId));
  if (opts.sessionId) filters.push(eq(sessions.id, opts.sessionId));
  const rows = ctx.db
    .select({ id: sessions.id, startedAt: sessions.startedAt, lastAt: max(sessionEvents.at) })
    .from(sessions)
    .leftJoin(sessionEvents, eq(sessionEvents.sessionId, sessions.id))
    .where(and(...filters))
    .groupBy(sessions.id)
    .all();
  const ended: string[] = [];
  for (const r of rows) {
    const last = r.lastAt ? new Date(r.lastAt as unknown as number).getTime() : r.startedAt.getTime();
    if (now - last < TUNING.ABANDON_AFTER_MS) continue;
    appendEvents(r.id, [{ type: "session_ended", at: now, payload: {} }], ctx.db);
    onSessionEnded(r.id, ctx.db);
    ended.push(r.id);
  }
  return ended;
}
