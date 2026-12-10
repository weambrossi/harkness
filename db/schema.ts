/**
 * FYSM 168 oral-exam practice schema (SQLite via Drizzle).
 * Change it, then run `npm run db:generate` to add a migration.
 */
import { sqliteTable, text, integer, uniqueIndex, index } from "drizzle-orm/sqlite-core";
import { createId } from "@paralleldrive/cuid2";
import type { ExamItem } from "@/lib/exam/items";
import type { ExamReport } from "@/lib/exam/report";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => createId());

const ts = (name: string) => integer(name, { mode: "timestamp_ms" });

const createdAt = () =>
  ts("created_at")
    .notNull()
    .$defaultFn(() => new Date());

/** A student in the class. No accounts: they join with the class passcode and a name, and a signed cookie remembers them. */
export const learners = sqliteTable("learners", {
  id: id(),
  name: text("name").notNull(),
  /** Their (up to) 8 exam items, in their order. */
  items: text("items", { mode: "json" }).$type<ExamItem[]>().notNull().default([]),
  createdAt: createdAt(),
  updatedAt: ts("updated_at")
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date()),
});

export type RoadmapStep = { itemId: string; text: string; done: boolean };

/** coach = practice with feedback after each answer; exam = a straight mock exam, no hints. */
export const EXAM_MODES = ["coach", "exam"] as const;
export type ExamMode = (typeof EXAM_MODES)[number];

export const EXAM_STATUSES = ["live", "ended", "reporting", "reported", "report_failed"] as const;
export type ExamStatus = (typeof EXAM_STATUSES)[number];

/** One practice oral exam. */
export const exams = sqliteTable(
  "exams",
  {
    id: id(),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learners.id, { onDelete: "cascade" }),
    status: text("status", { enum: EXAM_STATUSES }).notNull().default("live"),
    mode: text("mode", { enum: EXAM_MODES }).notNull().default("coach"),
    minutes: integer("minutes").notNull(),
    /** Snapshot of the items practised, so later edits to the list don't change old reports. */
    items: text("items", { mode: "json" }).$type<ExamItem[]>().notNull(),
    currentItemId: text("current_item_id"),
    startedAt: ts("started_at").notNull(),
    endedAt: ts("ended_at"),
    report: text("report", { mode: "json" }).$type<ExamReport>(),
    /** Coach mode: the prep checklist the examiner builds from its coaching. */
    roadmap: text("roadmap", { mode: "json" }).$type<RoadmapStep[]>().notNull().default([]),
    reportError: text("report_error"),
    model: text("model"),
  },
  (t) => [index("exams_learner_idx").on(t.learnerId)],
);

export const TURN_KINDS = ["value", "stakes", "main_points", "counter", "personal", "general", "follow_up", "closing"] as const;
export type TurnKind = (typeof TURN_KINDS)[number];

/** One thing said in an exam, by the examiner or the student. */
export const turns = sqliteTable(
  "turns",
  {
    id: id(),
    examId: text("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    role: text("role", { enum: ["examiner", "student"] }).notNull(),
    /** The exam item this turn is about; null for general questions. */
    itemId: text("item_id"),
    kind: text("kind", { enum: TURN_KINDS }),
    text: text("text").notNull(),
    /** Examiner's private note on the answer before this question (for the report). */
    note: text("note"),
    /** Coach mode: feedback to the student on their answer before this question. */
    coaching: text("coaching"),
    at: ts("at").notNull(),
  },
  (t) => [uniqueIndex("turns_exam_seq").on(t.examId, t.seq)],
);

export type Learner = typeof learners.$inferSelect;
export type Exam = typeof exams.$inferSelect;
export type Turn = typeof turns.$inferSelect;
