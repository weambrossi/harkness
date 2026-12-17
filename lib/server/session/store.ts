import "server-only";
import { and, asc, eq, inArray, max } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import {
  questions,
  sessionConcepts,
  sessionEvents,
  sessionStudents,
  sessions,
  type ConceptSnapshot,
  type Session,
  type StudentSnapshot,
} from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";
import type { NewEvent, SessionEvent } from "@/lib/session/types";

export type SessionBundle = {
  session: Session;
  concepts: { conceptId: string; position: number | null; snapshot: ConceptSnapshot }[];
  students: { studentId: string; briefId: string | null; snapshot: StudentSnapshot }[];
  events: SessionEvent[];
};

export function getSession(id: string, db: Db = getDb()) {
  return db.select().from(sessions).where(eq(sessions.id, id)).get();
}

export function loadEvents(sessionId: string, afterSeq = 0, db: Db = getDb()): SessionEvent[] {
  return db
    .select()
    .from(sessionEvents)
    .where(eq(sessionEvents.sessionId, sessionId))
    .orderBy(asc(sessionEvents.seq))
    .all()
    .filter((r) => r.seq > afterSeq)
    .map((r) => ({ id: r.id, seq: r.seq, at: r.at.getTime(), type: r.type, payload: r.payload }) as SessionEvent);
}

export function loadBundle(sessionId: string, db: Db = getDb()): SessionBundle | null {
  const session = getSession(sessionId, db);
  if (!session) return null;
  const concepts = db
    .select()
    .from(sessionConcepts)
    .where(eq(sessionConcepts.sessionId, sessionId))
    .all()
    .sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || a.snapshot.title.localeCompare(b.snapshot.title));
  const students = db
    .select()
    .from(sessionStudents)
    .where(eq(sessionStudents.sessionId, sessionId))
    .all()
    .sort((a, b) => a.snapshot.seatIndex - b.snapshot.seatIndex);
  return {
    session,
    concepts: concepts.map((c) => ({ conceptId: c.conceptId, position: c.position, snapshot: c.snapshot })),
    students: students.map((s) => ({ studentId: s.studentId, briefId: s.briefId, snapshot: s.snapshot })),
    events: loadEvents(sessionId, 0, db),
  };
}

/**
 * Appends events atomically with gap-free seq numbers, and mirrors question and
 * session state into their tables (TASKS T4.3).
 */
export function appendEvents(sessionId: string, newEvents: NewEvent[], db: Db = getDb()): SessionEvent[] {
  if (!newEvents.length) return [];
  return db.transaction((tx) => {
    const session = tx.select().from(sessions).where(eq(sessions.id, sessionId)).get();
    if (!session) throw new Error("Session not found");
    const startedAt = session.startedAt.getTime();
    const row = tx.select({ m: max(sessionEvents.seq) }).from(sessionEvents).where(eq(sessionEvents.sessionId, sessionId)).get();
    let seq = row?.m ?? 0;
    const out: SessionEvent[] = [];

    for (const e of newEvents) {
      seq += 1;
      const at = e.at ?? Date.now();
      const id = createId();
      const p = e.payload as Record<string, unknown>;
      const questionId = typeof p.questionId === "string" ? p.questionId : null;
      const studentId = typeof p.studentId === "string" ? p.studentId : null;
      tx.insert(sessionEvents)
        .values({
          id,
          sessionId,
          seq,
          type: e.type,
          at: new Date(at),
          elapsedMs: Math.max(0, at - startedAt),
          studentId,
          questionId,
          payload: p,
        })
        .run();
      mirror(tx as unknown as Db, sessionId, e, at);
      out.push({ id, seq, at, type: e.type, payload: e.payload } as SessionEvent);
    }
    return out;
  });
}

function mirror(tx: Db, sessionId: string, e: NewEvent, at: number) {
  const when = new Date(at);
  switch (e.type) {
    case "hand_raised": {
      const p = e.payload;
      tx.insert(questions)
        .values({
          id: p.questionId,
          sessionId,
          studentId: p.studentId,
          conceptId: p.conceptId ?? null,
          parentQuestionId: p.parentQuestionId ?? null,
          trigger: p.trigger,
          isHint: p.isHint,
          text: p.text,
          status: "raised",
          raisedAt: when,
        })
        .run();
      break;
    }
    case "hand_lowered":
      tx.update(questions)
        .set({ status: "expired", loweredAt: when })
        .where(and(eq(questions.id, e.payload.questionId), eq(questions.status, "raised")))
        .run();
      break;
    case "called_on":
      tx.update(questions).set({ status: "called_on", calledOnAt: when }).where(eq(questions.id, e.payload.questionId)).run();
      break;
    case "question_deferred":
      tx.update(questions)
        .set({ status: "deferred" })
        .where(and(eq(questions.id, e.payload.questionId), eq(questions.status, "called_on")))
        .run();
      break;
    case "hand_reraised":
      tx.update(questions)
        .set({ status: "raised" })
        .where(and(eq(questions.id, e.payload.questionId), eq(questions.status, "deferred")))
        .run();
      break;
    case "teacher_utterance":
      if (e.payload.role === "answer" && e.payload.questionId) {
        tx.update(questions)
          .set({ status: "answered", answerText: e.payload.text, answeredAt: when })
          .where(eq(questions.id, e.payload.questionId))
          .run();
      }
      break;
    case "answer_judged":
      tx.update(questions)
        .set({
          status: e.payload.resolved ? "resolved" : "unresolved",
          liveResolved: e.payload.resolved,
          liveConfidence: e.payload.confidence,
          liveNote: e.payload.stillConfusedAbout ?? null,
        })
        .where(eq(questions.id, e.payload.questionId))
        .run();
      break;
    case "concept_changed":
      tx.update(sessions).set({ currentConceptIndex: e.payload.index }).where(eq(sessions.id, sessionId)).run();
      break;
    case "timer_zero":
      tx.update(sessions).set({ timerZeroAt: when }).where(eq(sessions.id, sessionId)).run();
      break;
    case "session_ended":
      tx.update(sessions).set({ status: "ended", endedAt: when }).where(eq(sessions.id, sessionId)).run();
      tx.update(questions)
        .set({ status: "expired", loweredAt: when })
        .where(and(eq(questions.sessionId, sessionId), eq(questions.status, "raised")))
        .run();
      break;
  }
}

export function listSessionQuestions(sessionId: string, db: Db = getDb()) {
  return db.select().from(questions).where(eq(questions.sessionId, sessionId)).orderBy(asc(questions.raisedAt)).all();
}

export function sessionsFor(ids: string[], db: Db = getDb()) {
  if (!ids.length) return [];
  return db.select().from(sessions).where(inArray(sessions.id, ids)).all();
}
