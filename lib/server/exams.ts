import "server-only";
import { and, asc, count, desc, eq, gte, lt } from "drizzle-orm";
import { EXAM_MODES, exams, turns, type Exam, type ExamMode, type Learner, type RoadmapStep, type Turn } from "@/db/schema";
import type { Passage } from "@/lib/course/retrieve";
import { EXAM_LENGTHS, type ExamItem } from "@/lib/exam/items";
import { ExamReportSchema } from "@/lib/exam/report";
import { runJob } from "@/lib/server/ai/run";
import { ExaminerTurnSchema, examinerInstructions, examinerPrompt, type ExaminerTurn } from "@/lib/server/ai/prompts/examiner";
import { REPORT_INSTRUCTIONS, reportPrompt } from "@/lib/server/ai/prompts/report";
import { passagesFor } from "@/lib/server/course/corpus";
import { getDb } from "@/lib/server/db";
import { limits } from "@/lib/server/env";

/** Caps that keep one student (or a stuck tab) from running up the AI bill. */
export const MAX_TURNS = 140;
export const MAX_ANSWER_CHARS = 6000;
/** Passage budget per item, per examiner turn (~4k tokens). */
const TURN_BUDGET = 16_000;
const REPORT_BUDGET_PER_ITEM = 9_000;

export class ExamError extends Error {
  constructor(
    public readonly code: "not_found" | "not_live" | "limit" | "busy" | "invalid",
    message: string,
  ) {
    super(message);
    this.name = "ExamError";
  }
}

export type ExamBundle = { exam: Exam; turns: Turn[] };

export function loadExam(examId: string, learnerId: string): ExamBundle | null {
  const db = getDb();
  const exam = db.select().from(exams).where(and(eq(exams.id, examId), eq(exams.learnerId, learnerId))).get();
  if (!exam) return null;
  const list = db.select().from(turns).where(eq(turns.examId, examId)).orderBy(asc(turns.seq)).all();
  return { exam, turns: list };
}

export function listExams(learnerId: string): Exam[] {
  return getDb().select().from(exams).where(eq(exams.learnerId, learnerId)).orderBy(desc(exams.startedAt)).all();
}

function startOfToday(now: Date) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function checkStartLimits(learnerId: string, now = new Date()) {
  const db = getDb();
  const since = startOfToday(now);
  const mine = db.select({ n: count() }).from(exams).where(and(eq(exams.learnerId, learnerId), gte(exams.startedAt, since))).get()?.n ?? 0;
  const all = db.select({ n: count() }).from(exams).where(gte(exams.startedAt, since)).get()?.n ?? 0;
  const { examsPerStudentPerDay, examsPerDay } = limits();
  if (mine >= examsPerStudentPerDay) {
    throw new ExamError("limit", `That's ${examsPerStudentPerDay} practice exams today, the daily limit. Come back tomorrow (and reread in between!).`);
  }
  if (all >= examsPerDay) throw new ExamError("limit", "The class has used today's practice exams. Try again tomorrow.");
}

/* ───────────── Time and context ───────────── */

function minutesBetween(a: Date, b: Date) {
  return Math.max(0, (b.getTime() - a.getTime()) / 60_000);
}

export function examClock(exam: Exam, list: Turn[], now = new Date()) {
  const elapsedMin = minutesBetween(exam.startedAt, exam.endedAt ?? now);
  const perItemMin = exam.minutes / Math.max(exam.items.length, 1);
  const firstOnItem = list.find((t) => t.role === "examiner" && t.itemId === exam.currentItemId);
  const itemElapsedMin = firstOnItem ? minutesBetween(firstOnItem.at, now) : 0;
  return { totalMin: exam.minutes, elapsedMin, perItemMin, itemElapsedMin, timeUp: elapsedMin >= exam.minutes };
}

function recentText(list: Turn[], n: number) {
  return list
    .slice(-n)
    .map((t) => t.text)
    .join(" ");
}

function itemQuery(item: ExamItem) {
  return `${item.title} ${item.note}`;
}

/** Passages for the current item and (smaller) for the next one, so a transition question is grounded too. */
function turnPassages(exam: Exam, list: Turn[]): { itemId: string; passages: Passage[] }[] {
  const discussed = new Set(list.map((t) => t.itemId).filter(Boolean));
  const current = exam.items.find((i) => i.id === exam.currentItemId) ?? exam.items[0];
  const next = exam.items.find((i) => !discussed.has(i.id) && i.id !== current?.id);
  const out: { itemId: string; passages: Passage[] }[] = [];
  if (current) {
    out.push({
      itemId: current.id,
      passages: passagesFor({ readingIds: current.readingIds, query: `${itemQuery(current)} ${recentText(list, 4)}`, budgetChars: TURN_BUDGET }),
    });
  }
  if (next) {
    out.push({ itemId: next.id, passages: passagesFor({ readingIds: next.readingIds, query: itemQuery(next), budgetChars: TURN_BUDGET / 3 }) });
  }
  return out;
}

async function examinerTurn(exam: Exam, list: Turn[], now: Date): Promise<ExaminerTurn & { model: string }> {
  const clock = examClock(exam, list, now);
  const discussed = [...new Set(list.map((t) => t.itemId).filter((x): x is string => !!x))];
  const { output, model } = await runJob({
    job: "examinerTurn",
    tier: "strong",
    schema: ExaminerTurnSchema,
    instructions: examinerInstructions(exam.mode),
    prompt: examinerPrompt({
      items: exam.items,
      discussedItemIds: discussed,
      currentItemId: exam.currentItemId,
      time: clock,
      timeUp: clock.timeUp,
      passages: turnPassages(exam, list),
      transcript: list.map((t) => ({ role: t.role, itemId: t.itemId, text: t.text })),
      roadmap: exam.mode === "coach" ? exam.roadmap : undefined,
      prior: priorPractice(exam) || undefined,
    }),
    temperature: 0.7,
    timeoutMs: 45_000,
  });
  const valid = output.itemId === "general" || exam.items.some((i) => i.id === output.itemId);
  return { ...output, itemId: valid ? output.itemId : (exam.currentItemId ?? exam.items[0]?.id ?? "general"), model };
}

function appendTurn(examId: string, seq: number, t: Omit<typeof turns.$inferInsert, "examId" | "seq">) {
  return getDb()
    .insert(turns)
    .values({ examId, seq, ...t })
    .returning()
    .get();
}

async function addExaminerTurn(exam: Exam, list: Turn[]): Promise<Turn> {
  const now = new Date();
  const out = await examinerTurn(exam, list, now);
  const itemId = out.itemId === "general" ? null : out.itemId;
  const coaching = exam.mode === "coach" && list.length > 0 ? out.coaching.trim() || null : null;
  const turn = appendTurn(exam.id, list.length, { role: "examiner", itemId, kind: out.kind, text: out.say.trim(), note: out.note.trim() || null, coaching, at: now });
  getDb()
    .update(exams)
    .set({
      currentItemId: itemId ?? exam.currentItemId,
      model: out.model,
      // An empty list back (e.g. on the opening turn) keeps the roadmap rather than wiping it.
      ...(exam.mode === "coach" && out.roadmap.length ? { roadmap: cleanRoadmap(out.roadmap, exam.items) } : {}),
    })
    .where(eq(exams.id, exam.id))
    .run();
  return turn;
}

/**
 * What the student's earlier practice sessions found about the items in this
 * one (report ratings, gaps and next steps, and roadmap steps still open), so
 * each session builds on the last instead of starting from scratch.
 */
export function priorPractice(exam: Exam, limit = 3): string {
  const earlier = getDb()
    .select()
    .from(exams)
    .where(and(eq(exams.learnerId, exam.learnerId), lt(exams.startedAt, exam.startedAt)))
    .orderBy(desc(exams.startedAt))
    .limit(limit)
    .all();
  const ids = new Set(exam.items.map((i) => i.id));
  const title = (id: string) => exam.items.find((i) => i.id === id)?.title ?? "general";
  const lines: string[] = [];
  for (const [n, e] of earlier.entries()) {
    const when = n === 0 ? "Last session" : `${n + 1} sessions ago`;
    const parts: string[] = [];
    for (const r of e.report?.items ?? []) {
      if (!ids.has(r.itemId) || r.rating === "not_reached") continue;
      parts.push(`  ${title(r.itemId)}: ${r.rating}${r.gaps.length ? `; gaps: ${r.gaps.slice(0, 2).join(" / ")}` : ""}`);
    }
    if (e.report?.nextTime.length) parts.push(`  Next time: ${e.report.nextTime.slice(0, 3).join(" / ")}`);
    const open = e.roadmap.filter((s) => !s.done && (ids.has(s.itemId) || s.itemId === "general"));
    if (open.length) parts.push(`  Roadmap still open: ${open.map((s) => `${s.text} (${title(s.itemId)})`).join(" / ")}`);
    if (parts.length) lines.push(`${when} (${e.minutes} min, ${e.mode === "coach" ? "coaching" : "mock exam"}):\n${parts.join("\n")}`);
  }
  return lines.join("\n").slice(0, 3_000);
}

/** Open roadmap steps from the last coaching session, for the items in this one. */
function carriedRoadmap(learnerId: string, items: ExamItem[]): RoadmapStep[] {
  const last = getDb()
    .select({ roadmap: exams.roadmap })
    .from(exams)
    .where(and(eq(exams.learnerId, learnerId), eq(exams.mode, "coach")))
    .orderBy(desc(exams.startedAt))
    .limit(1)
    .get();
  const ids = new Set(items.map((i) => i.id));
  return (last?.roadmap ?? []).filter((s) => !s.done && (ids.has(s.itemId) || s.itemId === "general")).slice(0, 8);
}

/** Keep the model's roadmap sane: known items only, short, at most 8 steps. */
export function cleanRoadmap(steps: ExaminerTurn["roadmap"], items: ExamItem[]): RoadmapStep[] {
  const ids = new Set(items.map((i) => i.id));
  return steps
    .map((s) => ({ itemId: ids.has(s.itemId) ? s.itemId : "general", text: s.text.trim().slice(0, 120), done: !!s.done }))
    .filter((s) => s.text)
    .slice(0, 8);
}

/* ───────────── Lifecycle ───────────── */

export async function startExam(learner: Learner, opts: { itemIds: string[]; minutes: number; mode?: ExamMode }): Promise<string> {
  const items = opts.itemIds.map((id) => learner.items.find((i) => i.id === id)).filter((i): i is ExamItem => !!i);
  if (!items.length) throw new ExamError("invalid", "Pick at least one of your items to practise.");
  if (!(EXAM_LENGTHS as readonly number[]).includes(opts.minutes)) throw new ExamError("invalid", "Pick an exam length.");
  const mode = opts.mode ?? "coach";
  if (!EXAM_MODES.includes(mode)) throw new ExamError("invalid", "Pick a practice mode.");
  checkStartLimits(learner.id);

  const exam = getDb()
    .insert(exams)
    .values({
      learnerId: learner.id,
      mode,
      minutes: opts.minutes,
      items,
      currentItemId: items[0].id,
      startedAt: new Date(),
      // Coaching picks up where the last coaching session's roadmap left off.
      roadmap: mode === "coach" ? carriedRoadmap(learner.id, items) : [],
    })
    .returning()
    .get();
  try {
    await addExaminerTurn(exam, []);
  } catch (error) {
    getDb().delete(exams).where(eq(exams.id, exam.id)).run();
    throw error;
  }
  return exam.id;
}

const inFlight = new Set<string>();

/** The student answers; the examiner replies. */
export async function answer(examId: string, learnerId: string, text: string): Promise<Turn[]> {
  const clean = text.trim();
  if (!clean) throw new ExamError("invalid", "Say or type an answer first.");
  if (clean.length > MAX_ANSWER_CHARS) throw new ExamError("invalid", "That answer is too long for one turn. Break it up.");
  if (inFlight.has(examId)) throw new ExamError("busy", "Still thinking about your last answer.");
  inFlight.add(examId);
  try {
    const bundle = loadExam(examId, learnerId);
    if (!bundle) throw new ExamError("not_found", "Exam not found.");
    const { exam, turns: list } = bundle;
    if (exam.status !== "live") throw new ExamError("not_live", "This exam has ended.");
    if (list.length >= MAX_TURNS) throw new ExamError("limit", "This exam has reached its length limit. End it to get your feedback.");
    if (list.at(-1)?.role !== "examiner") throw new ExamError("busy", "Still thinking about your last answer.");
    if (list.at(-1)?.kind === "closing") throw new ExamError("not_live", "The examiner has closed the exam. End it to get your feedback.");

    const last = list.at(-1)!;
    const studentTurn = appendTurn(examId, list.length, { role: "student", itemId: last.itemId, text: clean, at: new Date() });
    const examinerReply = await addExaminerTurn(exam, [...list, studentTurn]);
    return [studentTurn, examinerReply];
  } finally {
    inFlight.delete(examId);
  }
}

export function endExam(examId: string, learnerId: string): Exam {
  const bundle = loadExam(examId, learnerId);
  if (!bundle) throw new ExamError("not_found", "Exam not found.");
  if (bundle.exam.status !== "live") return bundle.exam;
  return getDb().update(exams).set({ status: "ended", endedAt: new Date() }).where(eq(exams.id, examId)).returning().get();
}

/** Writes the feedback report. Runs after the response (see the end route). */
export async function writeReport(examId: string, learnerId: string): Promise<void> {
  const db = getDb();
  const bundle = loadExam(examId, learnerId);
  if (!bundle || !["ended", "report_failed"].includes(bundle.exam.status)) return;
  const { exam, turns: list } = bundle;
  db.update(exams).set({ status: "reporting", reportError: null }).where(eq(exams.id, examId)).run();

  try {
    const passages = exam.items.map((item) => {
      const said = list
        .filter((t) => t.itemId === item.id)
        .map((t) => t.text)
        .join(" ");
      return { itemId: item.id, passages: passagesFor({ readingIds: item.readingIds, query: `${itemQuery(item)} ${said}`, budgetChars: REPORT_BUDGET_PER_ITEM }) };
    });
    const { output, model } = await runJob({
      job: "examReport",
      tier: "strong",
      schema: ExamReportSchema,
      instructions: REPORT_INSTRUCTIONS,
      prompt: reportPrompt({
        items: exam.items,
        passages,
        transcript: list.map((t) => ({ role: t.role, itemId: t.itemId, text: t.text })),
        notes: list.filter((t) => t.note).map((t) => ({ itemId: t.itemId, note: t.note! })),
        minutes: exam.minutes,
        elapsedMin: examClock(exam, list).elapsedMin,
      }),
      timeoutMs: 180_000,
    });
    db.update(exams).set({ status: "reported", report: output, model }).where(eq(exams.id, examId)).run();
  } catch (error) {
    console.error("[report]", error);
    db.update(exams)
      .set({ status: "report_failed", reportError: "Couldn't write the feedback. Try again in a minute." })
      .where(eq(exams.id, examId))
      .run();
  }
}

/** Students only ever talk to the examiner; a student who never answered has nothing to report on. */
export function hasStudentTurns(list: Turn[]) {
  return list.some((t) => t.role === "student");
}
