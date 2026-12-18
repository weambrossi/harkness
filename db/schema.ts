/**
 * Harkness v1 schema (SQLite via Drizzle). See docs/TASKS.md "Data model".
 * Change it, then run `npm run db:generate` to add a migration.
 */
import { sqliteTable, text, integer, real, primaryKey, uniqueIndex, index } from "drizzle-orm/sqlite-core";
import { createId } from "@paralleldrive/cuid2";
import type { ClassroomColor } from "@/lib/palette";
import type { AvatarSpec, Persona } from "@/lib/students/types";
import type { Locator } from "@/lib/material/types";
import type { MaterialNotes } from "@/lib/material/notes";
import type { StudentBrief } from "@/lib/students/brief";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => createId());

const ts = (name: string) => integer(name, { mode: "timestamp_ms" });

const createdAt = () =>
  ts("created_at")
    .notNull()
    .$defaultFn(() => new Date());

const updatedAt = () =>
  ts("updated_at")
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date());

/* ───────────── Classrooms and material ───────────── */

export const classrooms = sqliteTable("classrooms", {
  id: id(),
  name: text("name").notNull(),
  /** A palette name ("mint") or a custom "#rrggbb" hex. */
  color: text("color").$type<ClassroomColor>().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const MATERIAL_KINDS = ["pdf", "docx", "pptx", "text", "code", "image"] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

export const materials = sqliteTable(
  "materials",
  {
    id: id(),
    classroomId: text("classroom_id")
      .notNull()
      .references(() => classrooms.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    kind: text("kind", { enum: MATERIAL_KINDS }).notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storagePath: text("storage_path").notNull(),
    status: text("status", { enum: ["uploaded", "extracting", "extracted", "failed"] })
      .notNull()
      .default("uploaded"),
    error: text("error"),
    charCount: integer("char_count").notNull().default(0),
    conceptsStatus: text("concepts_status", { enum: ["pending", "running", "done", "failed"] })
      .notNull()
      .default("pending"),
    conceptsError: text("concepts_error"),
    /** Structured notes: the Teacher's outline and the agents' JSON. Null until the file has been read. */
    notes: text("notes", { mode: "json" }).$type<MaterialNotes>(),
    createdAt: createdAt(),
  },
  (t) => [index("materials_classroom_idx").on(t.classroomId)],
);

export const materialChunks = sqliteTable(
  "material_chunks",
  {
    id: id(),
    materialId: text("material_id")
      .notNull()
      .references(() => materials.id, { onDelete: "cascade" }),
    classroomId: text("classroom_id")
      .notNull()
      .references(() => classrooms.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    locator: text("locator", { mode: "json" }).$type<Locator>().notNull(),
    text: text("text").notNull(),
    tokenEstimate: integer("token_estimate").notNull(),
  },
  (t) => [index("chunks_material_idx").on(t.materialId), index("chunks_classroom_idx").on(t.classroomId)],
);

/* ───────────── Concepts ───────────── */

export const concepts = sqliteTable(
  "concepts",
  {
    id: id(),
    classroomId: text("classroom_id")
      .notNull()
      .references(() => classrooms.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    position: integer("position").notNull(),
    origin: text("origin", { enum: ["ai", "teacher"] }).notNull(),
    edited: integer("edited", { mode: "boolean" }).notNull().default(false),
    isNew: integer("is_new", { mode: "boolean" }).notNull().default(false),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("concepts_classroom_idx").on(t.classroomId)],
);

export const subtopics = sqliteTable(
  "subtopics",
  {
    id: id(),
    conceptId: text("concept_id")
      .notNull()
      .references(() => concepts.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    position: integer("position").notNull(),
    origin: text("origin", { enum: ["ai", "teacher"] }).notNull(),
    edited: integer("edited", { mode: "boolean" }).notNull().default(false),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("subtopics_concept_idx").on(t.conceptId)],
);

export const conceptSources = sqliteTable(
  "concept_sources",
  {
    conceptId: text("concept_id")
      .notNull()
      .references(() => concepts.id, { onDelete: "cascade" }),
    /** "" = concept-level source (SQLite PKs can't hold NULL safely). */
    subtopicId: text("subtopic_id").notNull().default(""),
    chunkId: text("chunk_id")
      .notNull()
      .references(() => materialChunks.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.conceptId, t.subtopicId, t.chunkId] })],
);

/* ───────────── Students ───────────── */

const PERSONAS = ["curious", "skeptic", "confused", "overachiever", "quiet"] as const satisfies readonly Persona[];

const studentSettings = () => ({
  name: text("name").notNull(),
  avatar: text("avatar", { mode: "json" }).$type<AvatarSpec>().notNull(),
  persona: text("persona", { enum: PERSONAS }).notNull(),
  personaNotes: text("persona_notes").notNull().default(""),
  knowledgeLevel: integer("knowledge_level").notNull(),
  voiceId: text("voice_id"),
});

export const presets = sqliteTable("presets", {
  id: text("id").primaryKey(),
  ...studentSettings(),
});

export const savedStudents = sqliteTable("saved_students", {
  id: id(),
  ...studentSettings(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const students = sqliteTable(
  "students",
  {
    id: id(),
    classroomId: text("classroom_id")
      .notNull()
      .references(() => classrooms.id, { onDelete: "cascade" }),
    source: text("source", { enum: ["preset", "saved", "custom"] }).notNull(),
    sourceId: text("source_id"),
    ...studentSettings(),
    seatIndex: integer("seat_index").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("students_classroom_idx").on(t.classroomId)],
);

export const studentBriefs = sqliteTable(
  "student_briefs",
  {
    id: id(),
    studentId: text("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    classroomId: text("classroom_id")
      .notNull()
      .references(() => classrooms.id, { onDelete: "cascade" }),
    inputsHash: text("inputs_hash").notNull(),
    brief: text("brief", { mode: "json" }).$type<StudentBrief>(),
    digest: text("digest").notNull().default(""),
    model: text("model").notNull().default(""),
    status: text("status", { enum: ["pending", "ready", "failed"] }).notNull(),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("briefs_student_idx").on(t.studentId)],
);

/* ───────────── Sessions ───────────── */

export const outlines = sqliteTable("outlines", {
  id: id(),
  classroomId: text("classroom_id")
    .notNull()
    .references(() => classrooms.id, { onDelete: "cascade" }),
  source: text("source", { enum: ["paste", "file"] }).notNull(),
  filename: text("filename"),
  text: text("text").notNull(),
  createdAt: createdAt(),
});

export const SESSION_STATUSES = ["live", "ended", "scoring", "scored", "scoring_failed"] as const;

export const sessions = sqliteTable(
  "sessions",
  {
    id: id(),
    classroomId: text("classroom_id")
      .notNull()
      .references(() => classrooms.id, { onDelete: "cascade" }),
    mode: text("mode", { enum: ["guided", "open"] }).notNull(),
    timerMinutes: integer("timer_minutes").notNull(),
    status: text("status", { enum: SESSION_STATUSES }).notNull().default("live"),
    startedAt: ts("started_at").notNull(),
    timerEndsAt: ts("timer_ends_at").notNull(),
    timerZeroAt: ts("timer_zero_at"),
    endedAt: ts("ended_at"),
    currentConceptIndex: integer("current_concept_index").notNull().default(0),
    outlineId: text("outline_id").references(() => outlines.id, { onDelete: "set null" }),
    scoringError: text("scoring_error"),
  },
  (t) => [index("sessions_classroom_idx").on(t.classroomId)],
);

export type ConceptSnapshot = { title: string; subtopics: { id: string; title: string }[] };

export const sessionConcepts = sqliteTable(
  "session_concepts",
  {
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    conceptId: text("concept_id").notNull(),
    /** Guided: order of the chosen concepts. Open: null (all concepts are candidates). */
    position: integer("position"),
    snapshot: text("snapshot", { mode: "json" }).$type<ConceptSnapshot>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.conceptId] })],
);

export type StudentSnapshot = {
  name: string;
  avatar: AvatarSpec;
  persona: Persona;
  personaNotes: string;
  knowledgeLevel: number;
  voiceId: string | null;
  seatIndex: number;
  digest: string;
};

export const sessionStudents = sqliteTable(
  "session_students",
  {
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    studentId: text("student_id").notNull(),
    briefId: text("brief_id"),
    snapshot: text("snapshot", { mode: "json" }).$type<StudentSnapshot>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.studentId] })],
);

export const sessionEvents = sqliteTable(
  "session_events",
  {
    id: id(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    type: text("type").notNull(),
    at: ts("at").notNull(),
    elapsedMs: integer("elapsed_ms").notNull(),
    studentId: text("student_id"),
    questionId: text("question_id"),
    payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  },
  (t) => [uniqueIndex("events_session_seq").on(t.sessionId, t.seq)],
);

export const TRIGGERS = ["wrong", "unclear", "skipped", "pause", "follow_up"] as const;
export const QUESTION_STATUSES = ["raised", "expired", "called_on", "deferred", "answered", "resolved", "unresolved"] as const;

export const questions = sqliteTable(
  "questions",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    studentId: text("student_id").notNull(),
    conceptId: text("concept_id"),
    parentQuestionId: text("parent_question_id"),
    trigger: text("trigger", { enum: TRIGGERS }).notNull(),
    isHint: integer("is_hint", { mode: "boolean" }).notNull().default(false),
    text: text("text").notNull(),
    status: text("status", { enum: QUESTION_STATUSES }).notNull(),
    raisedAt: ts("raised_at").notNull(),
    calledOnAt: ts("called_on_at"),
    loweredAt: ts("lowered_at"),
    answerText: text("answer_text"),
    answeredAt: ts("answered_at"),
    liveResolved: integer("live_resolved", { mode: "boolean" }),
    liveConfidence: real("live_confidence"),
    liveNote: text("live_note"),
    finalScore: integer("final_score"),
    finalFeedback: text("final_feedback"),
  },
  (t) => [index("questions_session_idx").on(t.sessionId)],
);

/* ───────────── Reports ───────────── */

export type ReportGap = { conceptId: string; subtopicId?: string; text: string; chunkIds: string[] };
export type ReportMistake = { eventId: string; statement: string; whyWrong: string; chunkIds: string[] };
export type CoverageItem = { conceptId: string; subtopicId: string; explained: 0 | 0.5 | 1 };

export const reports = sqliteTable("reports", {
  id: id(),
  sessionId: text("session_id")
    .notNull()
    .unique()
    .references(() => sessions.id, { onDelete: "cascade" }),
  overall: integer("overall").notNull(),
  accuracy: integer("accuracy").notNull(),
  coverage: integer("coverage").notNull(),
  resolving: integer("resolving").notNull(),
  clarity: integer("clarity").notNull(),
  clarityNotes: text("clarity_notes").notNull().default(""),
  coverageDetail: text("coverage_detail", { mode: "json" }).$type<CoverageItem[]>().notNull(),
  gaps: text("gaps", { mode: "json" }).$type<ReportGap[]>().notNull(),
  mistakes: text("mistakes", { mode: "json" }).$type<ReportMistake[]>().notNull(),
  model: text("model").notNull(),
  createdAt: createdAt(),
});

export const conceptStrength = sqliteTable(
  "concept_strength",
  {
    id: id(),
    classroomId: text("classroom_id")
      .notNull()
      .references(() => classrooms.id, { onDelete: "cascade" }),
    conceptId: text("concept_id").notNull(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    rating: text("rating", { enum: ["strong", "okay", "weak"] }).notNull(),
    explainedScore: integer("explained_score").notNull(),
    questionsScore: integer("questions_score"),
    rationale: text("rationale").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("strength_classroom_idx").on(t.classroomId)],
);

export type Classroom = typeof classrooms.$inferSelect;
export type Material = typeof materials.$inferSelect;
export type MaterialChunk = typeof materialChunks.$inferSelect;
export type Concept = typeof concepts.$inferSelect;
export type Subtopic = typeof subtopics.$inferSelect;
export type Preset = typeof presets.$inferSelect;
export type SavedStudent = typeof savedStudents.$inferSelect;
export type Student = typeof students.$inferSelect;
export type StudentBriefRow = typeof studentBriefs.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type SessionEventRow = typeof sessionEvents.$inferSelect;
export type QuestionRow = typeof questions.$inferSelect;
export type Report = typeof reports.$inferSelect;
export type ConceptStrengthRow = typeof conceptStrength.$inferSelect;
export type Outline = typeof outlines.$inferSelect;
