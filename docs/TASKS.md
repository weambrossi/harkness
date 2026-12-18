# Harkness v1: Implementation Tasks

This file breaks the v1 build ([BUILD-PLAN.md](BUILD-PLAN.md), milestones M0–M8) into ordered tasks. Each task is a vertical slice that can be finished and checked in about half a day and leaves the app runnable.

Source of truth: [SPEC.md](SPEC.md), [DESIGN.md](DESIGN.md), [GLOSSARY.md](GLOSSARY.md). Terms follow the glossary exactly: the **Teacher** is the human user, a **Student** is an AI agent. Where the docs don't settle something, the task points to a numbered item in [Questions for the Teacher](#questions-for-the-teacher) instead of guessing. Those questions are about product decisions; "Teacher" there means the product owner reading this file.

**Contents**

1. [Conventions](#conventions)
2. [Data model](#data-model)
3. [AI pipeline](#ai-pipeline)
4. [Live session state machine](#live-session-state-machine)
5. [Tasks by milestone](#tasks-by-milestone) (M0–M8)
6. [After v1](#after-v1)
7. [Secrets checklist](#secrets-checklist)
8. [Risk list and spikes](#risk-list-and-spikes)
9. [Suggested build order and critical path](#suggested-build-order-and-critical-path)
10. [Dependency graph](#dependency-graph)
11. [Questions for the Teacher](#questions-for-the-teacher)

---

## Conventions

### Folder layout (Next.js App Router)

```
app/
  (app)/                      ← routes WITH the sidebar shell
    layout.tsx                ← sidebar + graph-paper main area
    page.tsx                  ← Home: what to teach next
    classrooms/[classroomId]/
      layout.tsx              ← serif title + highlighter + tabs
      material/page.tsx
      concepts/page.tsx
      students/page.tsx
      sessions/page.tsx       ← session history (M8) + "Start session"
      sessions/new/page.tsx   ← session setup (M4)
      sessions/[sessionId]/report/page.tsx   (M5)
      progress/page.tsx       (M8)
    classrooms/[classroomId]/saved-students/page.tsx  ← Saved students
    activity/page.tsx         ← every past session, newest first
    settings/page.tsx
  (live)/                     ← routes WITHOUT the sidebar (focus mode)
    live/[sessionId]/page.tsx ← classroom screen (M4)
  api/                        ← route handlers (the only place AI/TTS keys are used)
components/
  ui/                         ← shadcn/ui primitives (owned)
  stationery/                 ← Highlighter, StickyNote, HighlighterButton
  avatars/                    ← BlobAvatar, PhotoAvatar, Avatar (style switch)
  classroom/                  ← HarknessTable, DialogueBox, QuestionStack, TopBar, Captions
lib/                          ← pure, framework-free logic (unit-tested; safe on client)
  session/                    ← state machine, hand-raise policy, timer, tuning
  concepts/                   ← merge logic
  scoring/                    ← weights, coverage math, strength aggregation
  speech/                     ← pause segmenter, name matcher
lib/server/                   ← server-only modules; every file starts with `import "server-only"`
  env.ts, db.ts, files.ts
  ai/                         ← models.ts, client.ts, jobs/*.ts, prompts/*.ts
  tts/                        ← elevenlabs.ts
  material/                   ← extractors
db/
  schema.ts                   ← Drizzle schema (sqlite-core)
  migrations/
  seed/presets.ts
data/                         ← gitignored: harkness.db, uploads/, ai-calls.jsonl
scripts/                      ← evals and spikes (run with tsx, read .env.local)
```

### Rules that apply to every task

- **Keys stay on the server.** `OPENROUTER_API_KEY` and `ELEVENLABS_API_KEY` are only read in `lib/server/env.ts`. Every module that imports it starts with `import "server-only"`, so importing it from a client component fails the build.
- **Pure logic lives in `lib/`** with no React, DB, or network imports, so the hard rules (hand raises, timer, merging, scoring math) are unit-tested without mocks.
- **Every AI call goes through one job runner** (`lib/server/ai/run.ts`): Zod schema in, typed object out, model chosen by tier, and latency + token counts appended to `data/ai-calls.jsonl`. With `AI_MOCK=1` it returns fixture objects, so UI work and tests run offline.
- **Tests:** Vitest for unit and route-handler integration tests (in-memory SQLite, mocked model). Playwright for three smoke flows (added in M1, M4, M5).
- **UI:** colours only through tokens (DESIGN "Theming"). Every screen checked in light and dark. Every animation respects `prefers-reduced-motion`.
- **IDs:** text IDs (cuid2) everywhere so the move to Postgres `uuid`/`text` is trivial.

---

## Data model

All tables are Drizzle `sqlite-core` in `db/schema.ts`. Timestamps are `integer({ mode: "timestamp_ms" })`, JSON columns are `text({ mode: "json" }).$type<T>()`, enums are `text({ enum: [...] })`. All foreign keys cascade on delete from their classroom or session (see Q22).

### Classrooms and material

**`classrooms`** (T0.5, T1.1)

| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| name | text not null | e.g. "Database Fundamentals" |
| color | text enum | `yellow, pink, blue, mint, orange, lavender, coral, sage` (DESIGN "Classroom palette") |
| created_at, updated_at | timestamp | |

**`materials`** (T1.3)

| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| classroom_id | FK → classrooms | |
| filename | text | original name |
| kind | text enum | `pdf, docx, pptx, text, code, image` (`image` from M7) |
| mime_type, size_bytes | text, int | |
| storage_path | text | `data/uploads/<classroomId>/<materialId>.<ext>` |
| status | text enum | `uploaded, extracting, extracted, failed` |
| error | text null | shown on the material row |
| char_count | int | |
| concepts_status | text enum | `pending, running, done, failed` (T2.2) |
| created_at | timestamp | |

**`material_chunks`** (T1.4): extracted text split by page/slide/line range, so gaps and mistakes can link to a precise spot (SPEC §5 "linked to the source material").

| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| material_id | FK → materials | |
| classroom_id | FK → classrooms | denormalised for classroom-wide queries |
| ordinal | int | order within the material |
| locator | json | `{ page?: number; slide?: number; lineStart?: number; lineEnd?: number }` |
| text | text | |
| token_estimate | int | chars / 4; used for prompt budgeting |

### Concepts

**`concepts`** (T2.1)

| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| classroom_id | FK | |
| title | text | |
| summary | text | one or two sentences from the model or the Teacher |
| position | int | Teacher's order |
| origin | text enum | `ai, teacher` |
| edited | bool | Teacher renamed or rewrote it; merge never overwrites |
| deleted_at | timestamp null | tombstone so a re-run does not resurrect it (Q17) |
| created_at, updated_at | timestamp | |

**`subtopics`** (T2.1): same shape as `concepts` with `concept_id` FK instead of `classroom_id`.

**`concept_sources`** (T2.2): which chunks support a concept or subtopic. Columns `concept_id`, `subtopic_id` (null = concept-level), `chunk_id`. Composite PK. Used to pick material excerpts for live calls and to link report gaps.

### Students

**`presets`** (T3.2): read-only rows seeded from `db/seed/presets.ts` (roster pending Q15).

| Column | Type | Notes |
|---|---|---|
| id | text PK | stable key, e.g. `preset_skeptic` |
| name | text | |
| avatar | json | `AvatarSpec` (below) |
| persona | text enum | `curious, skeptic, confused, overachiever, quiet` (SPEC §2 examples) |
| persona_notes | text | extra personality text fed to prompts |
| knowledge_level | int | 0 (beginner) … 100 (advanced) |
| voice_id | text null | ElevenLabs voice ID |

**`saved_students`** (T3.5): the Teacher's reusable library. Same columns as `presets` plus `created_at, updated_at`.

**`students`** (T3.4): a Student seated in one classroom. Copied from a preset or saved student, so editing here never changes the source (Q19).

| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| classroom_id | FK | |
| source | text enum | `preset, saved, custom` |
| source_id | text null | preset or saved student it came from |
| name, avatar, persona, persona_notes, knowledge_level, voice_id | | as `presets` |
| seat_index | int | position around the Harkness table |
| created_at, updated_at | timestamp | |

```ts
type AvatarSpec =
  | { style: "blob"; variant: string }          // v1
  | { style: "photo"; path: string }            // v1 (T3.6)
  | { style: "crayon" | "chibi" | "lowpoly"; set: string }; // After v1
```

**`student_briefs`** (T3.7)

| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| student_id | FK → students | |
| classroom_id | FK | |
| inputs_hash | text | hash of student settings + concept list + material ids; a mismatch marks it stale |
| brief | json | `StudentBrief` (AI pipeline A3) |
| digest | text | ≤ 120-word compact form for live fast-tier prompts |
| model | text | |
| status | text enum | `pending, ready, failed` |
| created_at | timestamp | |

### Sessions

**`sessions`** (T4.1)

| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| classroom_id | FK | |
| mode | text enum | `guided, open` |
| timer_minutes | int | 5, 10, or 15 |
| status | text enum | `live, ended, scoring, scored, scoring_failed` |
| started_at | timestamp | |
| timer_ends_at | timestamp | started_at + timer |
| timer_zero_at | timestamp null | when "no new hands" began |
| ended_at | timestamp null | Teacher pressed End |
| current_concept_index | int | Guided only |
| outline_id | FK null | M7 (T7.2) |

**`session_concepts`**: `session_id, concept_id, position, snapshot json` (title + subtopics at start, so later concept edits don't rewrite old reports). Open mode stores all classroom concepts with `position = null` as candidates for "touched" coverage.

**`session_students`**: `session_id, student_id, brief_id, snapshot json` (name, avatar, persona, level, voice) so old sessions keep their roster.

**`session_events`** (T4.3): append-only log; the scoring input.

| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| session_id | FK | |
| seq | int | unique per session, assigned by the server |
| type | text enum | see [saved events](#saved-events) |
| at | timestamp | wall clock |
| elapsed_ms | int | since session start |
| student_id | FK null | |
| question_id | FK null | |
| payload | json | per-type shape |

**`questions`** (T4.3): one row per raised hand; the live view of the event log.

| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| session_id, student_id | FK | |
| concept_id | FK null | |
| parent_question_id | FK null | set for follow-ups |
| trigger | text enum | `wrong, unclear, skipped, pause, follow_up` (SPEC §4) |
| is_hint | bool | question hints at a Teacher mistake |
| text | text | the question the Student will ask |
| status | text enum | `raised, expired, called_on, answered, resolved, unresolved` |
| raised_at, called_on_at, lowered_at, answered_at | timestamp null | |
| answer_text | text null | Teacher's answer |
| live_resolved | bool null | fast-tier judgement (A5) |
| live_confidence | real null | |
| live_note | text null | what's still confusing |
| final_score | int null | strong-tier score (A6) |
| final_feedback | text null | "what could have been clearer" |

**`reports`** (T5.1)

| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| session_id | FK unique | |
| overall | int | weighted in code (SPEC §5 weights) |
| accuracy, coverage, resolving, clarity | int | internal 0–100 (display: Q11) |
| coverage_detail | json | per in-scope subtopic: `{ conceptId, subtopicId, explained: 0 | 0.5 | 1 }` |
| gaps | json | `{ conceptId, subtopicId?, text, chunkIds[] }[]` |
| mistakes | json | `{ eventId, statement, whyWrong, chunkIds[] }[]` |
| model | text | |
| created_at | timestamp | |

**`concept_strength`** (T5.1, read in M8): one row per concept per session it was in scope or touched.

| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| classroom_id, concept_id, session_id | FK | |
| rating | text enum | `strong, okay, weak` |
| explained_score | int | 0–100 |
| questions_score | int null | null if no questions on this concept |
| rationale | text | |

**`outlines`** (T7.2, pending Q20): `id, session_id, source ('paste' | 'file'), text, created_at`.

### Moving to Postgres / Supabase later

| SQLite (v1) | Postgres (Supabase) |
|---|---|
| `sqlite-core` tables | Same table and column names in `pg-core`; one `schema.pg.ts` generated by hand from `schema.ts` |
| `text` cuid2 IDs | `text` (keep) or `uuid` |
| `integer` timestamp_ms | `timestamptz` |
| `text` JSON | `jsonb` (index `session_events.payload` only if needed) |
| `text({ enum })` | `pgEnum` |
| `data/uploads/` files | Supabase Storage bucket per classroom; `storage_path` becomes an object key |
| No owner column | Add `teacher_id` to `classrooms`, `saved_students`; enable RLS via classroom ownership |
| `better-sqlite3` driver | `postgres-js` driver; `drizzle.config.ts` dialect switch |

Keep all DB access in `lib/server/db.ts` and small query modules, never raw SQL in components, so the swap touches only the driver and schema files.

---

## AI pipeline

Every model call runs through `lib/server/ai/run.ts`, with model IDs in `lib/server/ai/models.ts`:

```ts
// lib/server/ai/models.ts
export const MODELS = {
  strong: process.env.MODEL_STRONG ?? "<strong model id, e.g. a Claude Sonnet/Opus slug>",
  fast:   process.env.MODEL_FAST   ?? "<fast model id, e.g. a Claude Haiku slug>",
  vision: process.env.MODEL_VISION ?? "<vision-capable model id>", // Q25
} as const;
export type Tier = keyof typeof MODELS;
```

Shared types:

```ts
type Persona = "curious" | "skeptic" | "confused" | "overachiever" | "quiet";
type Trigger = "wrong" | "unclear" | "skipped" | "pause" | "follow_up";
type ChunkRef = { chunkId: string; materialName: string; locator: Locator; text: string };
```

### A1 · Extract concepts (strong) — T2.2
Fires once per classroom when its first material finishes extracting, and on "Re-run" if the list is empty.

```ts
type ExtractConceptsInput = { classroomName: string; chunks: ChunkRef[] };
type ExtractConceptsOutput = {
  concepts: {
    title: string;
    summary: string;
    subtopics: { title: string; summary: string; sourceChunkIds: string[] }[];
    sourceChunkIds: string[];
  }[];
};
```
If chunks exceed the model's budget (configurable, e.g. 150k tokens), run per material and merge the results with A2.

### A2 · Merge concepts (strong) — T2.3
Fires when a new material finishes extracting in a classroom that already has concepts.

```ts
type MergeConceptsInput = {
  existing: { id: string; title: string; summary: string; deleted: boolean;
              subtopics: { id: string; title: string; deleted: boolean }[] }[];
  newChunks: ChunkRef[];
};
type MergeConceptsOutput = {
  newConcepts: ExtractConceptsOutput["concepts"];
  newSubtopics: { conceptId: string; title: string; summary: string; sourceChunkIds: string[] }[];
  extraSources: { conceptId: string; subtopicId?: string; chunkIds: string[] }[];
};
```
The model only *proposes*. `lib/concepts/merge.ts` applies it (dedupe by normalised title, never touches `edited` rows, never revives tombstones), so the edit-preservation rule is tested without a model.

### A3 · Write student brief (strong) — T3.7
Fires per Student when they're seated, when their settings change, and when the brief's `inputs_hash` no longer matches (Q18).

```ts
type StudentBriefInput = {
  classroomName: string;
  student: { name: string; persona: Persona; personaNotes: string; knowledgeLevel: number };
  concepts: { id: string; title: string; subtopics: string[] }[];
  materialDigest: ChunkRef[]; // top chunks per concept, budgeted
};
type StudentBrief = {
  knows: { conceptId: string; note: string }[];
  confusedAbout: { conceptId: string; confusion: string }[];
  questionStyle: string;       // how this persona asks
  vocabularyLevel: string;     // what words they'd use at this level
  sampleQuestions: string[];   // 3–5, for the debug view and prompt priming
  digest: string;              // ≤120 words, used live
};
```

### A4 · Class review: decide hand raises and write questions (fast, live) — T4.6, T4.10, T4.11
Fires after each typed message (M4) or each detected speech pause (M6), including the Teacher's answers. Never fires after timer zero (no new hands).

```ts
type ClassReviewInput = {
  mode: "guided" | "open";
  currentConcept?: { id: string; title: string; subtopics: string[] };
  sessionConcepts: { id: string; title: string }[];
  newTeacherText: string;            // everything since the last review
  recentTranscript: string;          // last ~1,500 tokens of teacher + student turns
  materialExcerpts: ChunkRef[];      // chunks for current/touched concepts, ≤ ~3k tokens
  students: {
    id: string; name: string; persona: Persona; knowledgeLevel: number;
    briefDigest: string;
    handState: "idle" | "raised" | "called_on";
  }[];
  pendingFollowUps: { questionId: string; studentId: string; original: string; stillConfusedAbout: string }[];
  naturalBreak: boolean;             // computed in code, see T4.10
};
type ClassReviewOutput = {
  issues: { kind: "wrong" | "unclear" | "skipped"; teacherStatement: string; chunkId?: string }[];
  topicEnded: boolean;
  candidates: {
    studentId: string;
    urge: number;                    // 0–1: how much this Student wants to ask now
    trigger: Trigger;
    question: string;                // in the Student's voice; hints, never gives the answer
    isHint: boolean;
    conceptId?: string;
    followUpOf?: string;             // questionId
  }[];
};
```
The output is a *proposal*. `lib/session/handRaisePolicy.ts` decides which hands actually go up (randomness, caps, already-raised, timer zero).

### A5 · Judge answer (fast, live) — T4.9
Fires when the Teacher finishes answering a called-on question (end of the typed message, or speech pause in M6).

```ts
type JudgeAnswerInput = {
  question: { id: string; text: string; trigger: Trigger; isHint: boolean };
  student: { name: string; persona: Persona; knowledgeLevel: number; briefDigest: string };
  answer: string;
  materialExcerpts: ChunkRef[];
};
type JudgeAnswerOutput = {
  resolved: boolean;
  confidence: number;               // 0–1
  stillConfusedAbout?: string;      // required when !resolved; seeds the follow-up
  answerContradictsMaterial: boolean;
};
```

### A6 · Score session (strong) — T5.1
Fires once when the Teacher ends the session (and on "Retry").

```ts
type ScoreSessionInput = {
  mode: "guided" | "open";
  inScopeConcepts: { id: string; title: string; subtopics: { id: string; title: string }[] }[]; // Guided: chosen; Open: all
  transcript: { eventId: string; elapsedMs: number; speaker: "teacher" | string; text: string }[];
  questions: { id: string; studentName: string; knowledgeLevel: number; text: string;
               answer?: string; status: string; liveResolved?: boolean }[];
  materialExcerpts: ChunkRef[];
  students: { name: string; knowledgeLevel: number }[];
};
type ScoreSessionOutput = {
  accuracy: { score: number; mistakes: { eventId: string; statement: string; whyWrong: string; chunkIds: string[] }[] };
  coverage: { touchedConceptIds: string[];   // used in Open mode
              subtopics: { conceptId: string; subtopicId: string; explained: 0 | 0.5 | 1 }[];
              gaps: { conceptId: string; subtopicId?: string; text: string; chunkIds: string[] }[] };
  clarity: { score: number; notes: string };
  questions: { questionId: string; score: number; couldBeClearer: string }[];
  conceptStrength: { conceptId: string; rating: "strong" | "okay" | "weak";
                     explainedScore: number; questionsScore?: number; rationale: string }[];
};
```
Code, not the model, computes: coverage % (Guided = chosen concepts' subtopics; Open = only touched concepts' subtopics), resolving confusion (from per-question scores, Q13), and the weighted overall (30/25/30/15).

### A7 · Transcribe image material (vision) — T7.3
Fires at upload for image files.

```ts
type TranscribeImageInput = { imageBase64: string; mimeType: string; filename: string };
type TranscribeImageOutput = {
  kind: "handwritten" | "typed" | "diagram" | "mixed";
  text: string;                     // full transcription, reading order
  diagramDescriptions: string[];
  unreadable: boolean;
};
```

### Non-model external calls

| Call | Service | When | Task |
|---|---|---|---|
| E1 · Speak a Student's line | ElevenLabs TTS, streaming | When a Student is called on (and for follow-ups) | T6.4 |
| E2 · List voices | ElevenLabs voices endpoint, cached server-side | Voice picker opens | T6.6 |

### Latency and cost notes for the live calls (A4, A5)

- **Budget:** pause/message → hands visible in **≤ 2 s p50, ≤ 4 s p95**. Students show the *Thinking* state the moment the call starts, which covers most of the wait.
- **Keep input small:** brief *digests* not full briefs; excerpts only for the current concept (Guided) or concepts the review flagged last time (Open); rolling transcript window. Target **4–8k input tokens, ≤ 600 output tokens** for A4 and **≤ 3k in / ≤ 150 out** for A5.
- **Stable prefix first** (instructions → classroom concepts → digests → excerpts, then the changing transcript) so provider prompt caching can apply where the chosen model supports it through OpenRouter. Confirm in spike R1.
- **One review in flight.** New text while a review runs is queued and sent as one combined review when it returns (latest-wins coalescing in T4.6).
- **Timeouts:** A4 6 s, A5 5 s. On timeout or error: no hands (A4) / treat as resolved and log (A5). The class never freezes.
- **Volume per 10-minute session:** roughly 20–40 A4 calls and 5–10 A5 calls, i.e. a few hundred thousand fast-tier input tokens. Cost per session is expected to be small on a Haiku-class model; T4.13 reads real token counts from `data/ai-calls.jsonl` and records the actual per-session cost against current OpenRouter pricing.

---

## Live session state machine

The live loop is a pure reducer in `lib/session/machine.ts` (T4.2): `(state, event) → { state, effects }`. The client runs it; effects (call A4/A5, persist event, play audio) are executed by a thin hook. On reload, the client replays `session_events` through the same reducer.

### Session level

```mermaid
stateDiagram-v2
    [*] --> Setup
    Setup --> Teaching: start (session_started)
    Teaching --> Reviewing: teacher message / speech pause
    Reviewing --> Teaching: review returns, no new hands
    Reviewing --> HandsUp: review returns, ≥1 hand raised
    HandsUp --> Teaching: all hands expire (45 s)
    HandsUp --> Reviewing: teacher keeps teaching
    HandsUp --> CalledOn: teacher clicks / says name
    CalledOn --> Answering: student's question shown/spoken, teacher starts answering
    Answering --> Judging: answer finished (message sent / pause)
    Judging --> Resolved: A5 resolved
    Judging --> Unresolved: A5 not resolved → follow-up queued
    Resolved --> Teaching
    Unresolved --> Teaching
    Teaching --> TimerZero: timer reaches 0
    HandsUp --> TimerZero: timer reaches 0
    TimerZero --> TimerZero: teacher keeps talking (no reviews, no new hands)
    TimerZero --> CalledOn: call on a hand still up (Q5)
    Teaching --> Ended: teacher ends early
    TimerZero --> Ended: teacher ends
    Ended --> Scoring: A6 starts
    Scoring --> Report: A6 done
    Scoring --> ScoringFailed: error (retry)
    ScoringFailed --> Scoring: retry
    Report --> [*]
```

`HandsUp`, `CalledOn`, etc. are not exclusive with teaching in practice: the reducer tracks a `phase` (`teaching | calledOn | answering | judging | timerZero | ended`) plus a per-question map. The diagram shows the Teacher's path through one question.

### Per question (one raised hand)

```mermaid
stateDiagram-v2
    [*] --> Raised: hand_raised
    Raised --> Expired: 45 s without call-on (hand_lowered)
    Raised --> CalledOn: called_on
    CalledOn --> Answered: teacher answer (teacher_utterance role=answer)
    Answered --> Resolved: answer_judged resolved
    Answered --> Unresolved: answer_judged not resolved
    Unresolved --> [*]: follow_up_queued → new question with parent at next natural break
    Resolved --> [*]
    Expired --> [*]
```

Avatar state follows the question: Raised → *Hand raised*; CalledOn → *Idle* while speaking (portrait in dialogue box); Resolved → *Happy* for 2 s then *Idle*; Unresolved → *Confused* until the follow-up is raised. During a review every Student without a raised hand shows *Thinking*.

### Rules the reducer enforces

| Rule | Source |
|---|---|
| A hand stays up until called on or 45 s pass; then it goes down quietly | SPEC §4 |
| At timer zero no review runs and no new hand goes up; the session continues until the Teacher ends it | SPEC §3 |
| Only Students with a raised hand can be called on | SPEC §4 |
| After a call-on, the Teacher's next message (or speech segment) is the answer | SPEC §3 ("stays until you start answering") |
| An unresolved answer queues a follow-up for that Student, asked at the next natural break from a different angle | SPEC §4 |
| One Student has at most one open question | Implementation rule; further caps come from class energy (SPEC §3) |
| Guided mode shows the current concept; advancing calls `advanceConcept()` | SPEC §3; trigger pending Q1 |

### Saved events

Saved to `session_events` (and mirrored into `questions` where marked ◆):

| Event | Saved when | Payload |
|---|---|---|
| `session_started` | Session created | `{ mode, timerMinutes, conceptIds, studentIds, timerEndsAt }` |
| `concept_changed` | Guided concept advances | `{ conceptId, index }` |
| `teacher_utterance` | Message sent / speech segment finalised | `{ text, input: "text" \| "voice", role: "teaching" \| "answer", questionId? }` |
| `review_completed` | A4 returns (or times out) | `{ reviewId, coversEventIds, latencyMs, model, issues, candidates, raisedQuestionIds, error? }` |
| `hand_raised` ◆ | Policy raises a hand | `{ questionId, trigger, isHint, text, conceptId?, parentQuestionId? }` |
| `hand_lowered` ◆ | 45 s expiry | `{ questionId, reason: "expired" }` |
| `called_on` ◆ | Click or spoken name | `{ questionId, via: "click" \| "voice" }` |
| `student_spoke` | Question shown/spoken | `{ questionId, text, audio: boolean }` |
| `answer_judged` ◆ | A5 returns | `{ questionId, resolved, confidence, stillConfusedAbout?, latencyMs }` |
| `follow_up_queued` ◆ | Unresolved answer | `{ questionId, parentQuestionId }` |
| `timer_zero` | Countdown hits 0 | `{}` |
| `session_ended` | Teacher ends | `{}` |
| `report_completed` / `report_failed` | A6 finishes / fails (server) | `{ reportId }` / `{ error }` |

**Not saved:** interim speech results, the typing animation, Thinking state, whiteboard strokes (Q21), audio bytes.

---

## Tasks by milestone

Format: each task lists **What & why**, **Files**, **Data**, **AI calls**, **UI**, **Acceptance**, **Tests**, **Depends on**. 🔐 marks tasks that touch a secret.

---

### M0 · Project setup

**Done when:** `npm run dev` shows a home page, and a test server route returns a reply from OpenRouter.

#### T0.1 · Scaffold Next.js app with tooling
- **What & why:** Create the Next.js App Router + TypeScript + Tailwind + shadcn/ui project with lint, format, Vitest, and Playwright wired up (BUILD-PLAN M0; SPEC §6 "Stack"). Everything later assumes these scripts exist.
- **Files:** `package.json` (scripts: `dev, build, lint, test, test:e2e, db:generate, db:migrate, db:seed`), `tsconfig.json` (strict), `app/layout.tsx`, `app/(app)/page.tsx`, `components.json`, `vitest.config.ts`, `playwright.config.ts`, `.gitignore` (`data/`, `.env.local`).
- **Data:** none.
- **AI calls:** none.
- **UI:** placeholder home page text only.
- **Acceptance:** `npm run dev` serves a page at `localhost:3000`; `npm run lint`, `npm test` (one sample test), and `npm run build` all pass.
- **Tests:** a trivial Vitest test proving the runner works.
- **Depends on:** —

#### T0.2 · Add design tokens, fonts, theme, and graph paper
- **What & why:** Define every DESIGN.md colour token as CSS variables for light and dark, map them to Tailwind and shadcn theme variables, load Inter and Instrument Serif, and draw the graph-paper background on `body` (DESIGN "Colour", "Typography", "Theming"). No component may hard-code a colour after this.
- **Files:** `app/globals.css`, `app/layout.tsx` (`next/font`), `lib/theme.ts`, `components/theme-provider.tsx`, `components/theme-toggle.tsx`.
- **Data:** none (theme choice in `localStorage`; default follows system).
- **AI calls:** none.
- **UI:** `--paper, --panel, --panel-hover, --ink, --ink-muted, --ink-faint, --line, --focus`; grid minor 16px / major 80px at the light and dark opacities in DESIGN; yellow text selection; type scale (Display serif 40/44 italic, H1 30/38 … Label 12/16 uppercase); 6px/8px radii; Lucide icons 16px.
- **Acceptance:** toggling theme switches every token; system dark mode is honoured on first load; grid visible but faint in both themes; selecting text shows yellow with ink text.
- **Tests:** unit test that the token map has the same keys for light and dark.
- **Depends on:** T0.1

#### T0.3 · Build the Notion-style app shell
- **What & why:** Add the 240px left sidebar (wordmark, Home, classroom list placeholder, "+ New classroom", Saved students, Settings, theme toggle) and the graph-paper main area with a centred white panel (DESIGN "App shell"). The `(live)` route group has no sidebar.
- **Files:** `app/(app)/layout.tsx`, `components/shell/sidebar.tsx`, `components/shell/wordmark.tsx`, `app/(app)/settings/page.tsx` (placeholder, Q24), `app/(app)/students/page.tsx` (placeholder), `app/(live)/layout.tsx`.
- **Data:** none.
- **AI calls:** none.
- **UI:** `--panel` sidebar with 1px `--line` right border; Instrument Serif wordmark; rows use `--panel-hover`; empty-state headline in serif.
- **Acceptance:** sidebar visible on `/`, `/settings`, `/students`; absent on any `/live/*` route; correct in light and dark.
- **Tests:** component test: sidebar renders nav items.
- **Depends on:** T0.2

#### T0.4 · Build highlighter, sticky note, and button components
- **What & why:** The only stationery touches: H1 highlighter stroke, secondary/text buttons whose stroke swipes in on hover, solid-ink primary buttons, and sticky-note choice cards with seeded tilt (DESIGN "Stationery touches", "Cut-paper look").
- **Files:** `components/stationery/highlighter.tsx`, `components/stationery/page-title.tsx` (H1 + stroke), `components/stationery/sticky-note.tsx`, `components/ui/button.tsx` (variants `primary | secondary | text`), `lib/seededTilt.ts`, `app/(app)/dev/stationery/page.tsx` (dev gallery).
- **Data:** none.
- **AI calls:** none.
- **UI:** stroke covers lower ~60% of text with ragged ends; hover swipe 180ms; sticky note 2px corners, classroom-colour fill, `#1B2233` text in both themes, tilt −1.5°…+1.5° seeded by ID, lifted-paper shadow, straighten + lift 150ms on hover; dark mode: strokes behind light text at ~35% opacity; reduced-motion → instant fills, no tilt animation. Accent comes from a `--accent` CSS variable (yellow by default).
- **Acceptance:** dev gallery shows all variants in all 8 palette colours, light and dark; the same ID always gives the same tilt; reduced-motion disables swipes.
- **Tests:** `seededTilt(id)` is deterministic and always within ±1.5°.
- **Depends on:** T0.2

#### T0.5 · Set up Drizzle and SQLite with first migration
- **What & why:** Add Drizzle ORM on `better-sqlite3`, a server-only DB client, and the first migration with the `classrooms` table (BUILD-PLAN M0; SPEC "Data storage"). Later tasks add their own tables in their own migrations.
- **Files:** `drizzle.config.ts`, `db/schema.ts`, `db/migrations/0000_*.sql`, `lib/server/db.ts` (`import "server-only"`, WAL mode, foreign keys on), `lib/server/testDb.ts` (in-memory DB with migrations for tests).
- **Data:** `classrooms` (id, name, color, created_at, updated_at).
- **AI calls:** none.
- **UI:** none.
- **Acceptance:** `npm run db:migrate` creates `data/harkness.db`; re-running is a no-op.
- **Tests:** integration test inserts and reads a classroom in the in-memory DB.
- **Depends on:** T0.1

#### T0.6 · Add env, model config, and server-only AI runner 🔐
- **What & why:** Validate env with Zod in a server-only module, add `.env.example`, put fast/strong/vision model IDs in config, and build the single AI job runner on the Vercel AI SDK + OpenRouter provider with structured output, timeouts, JSONL call logging, and an `AI_MOCK` mode (SPEC "AI provider", "Model tiers").
- **Files:** `.env.example` (`OPENROUTER_API_KEY=`, `ELEVENLABS_API_KEY=`, `MODEL_STRONG=`, `MODEL_FAST=`, `MODEL_VISION=`, `AI_MOCK=`), `lib/server/env.ts`, `lib/server/ai/models.ts`, `lib/server/ai/client.ts`, `lib/server/ai/run.ts` (`runJob<I,O>({ job, tier, schema, prompt, timeoutMs })`), `lib/server/ai/mocks/`.
- **Data:** appends to `data/ai-calls.jsonl` (`job, model, tier, latencyMs, inputTokens, outputTokens, ok`).
- **AI calls:** infrastructure only.
- **UI:** none.
- **Acceptance:** missing `OPENROUTER_API_KEY` gives a clear server error naming the variable; importing `lib/server/env.ts` from a `"use client"` file fails the build.
- **Tests:** `runJob` with a mock model returns a parsed object; schema-invalid output throws a typed error; timeout fires.
- **🔐 Secrets:** reads `OPENROUTER_API_KEY` and `ELEVENLABS_API_KEY` only here. Never prefixed `NEXT_PUBLIC_`, never returned in a response or logged.
- **Depends on:** T0.1

#### T0.7 · Add model ping route and key-leak check 🔐
- **What & why:** A dev-only route that calls the fast model through `runJob` and returns its reply, proving the M0 "done when", plus a build check that no key value reaches client bundles (SPEC "keys stay server-side").
- **Files:** `app/api/dev/ping/route.ts` (404 unless `NODE_ENV=development`), `scripts/check-no-secrets.ts` (scans `.next/static` for key values and env var names), `package.json` `postbuild` hook.
- **Data:** none.
- **AI calls:** fast tier, job `ping`, input "Say hello in five words", output `{ reply: string }`.
- **UI:** none.
- **Acceptance:** `curl localhost:3000/api/dev/ping` returns `{ reply }` from OpenRouter; `npm run build` fails if a key string appears in `.next/static`.
- **Tests:** route handler test with `AI_MOCK=1`.
- **🔐 Secrets:** uses the OpenRouter key server-side; the response contains only model text.
- **Depends on:** T0.6

---

### M1 · Classrooms and material

**Done when:** you can create "Database Fundamentals", upload a PDF and a code file, and see the extracted text.

#### T1.1 · Create, rename, and delete classrooms
- **What & why:** Server actions to create (name + palette colour), rename, and delete classrooms; the home page shows a sticky-note grid and the sidebar lists classrooms with colour tabs (SPEC §1; DESIGN "Classroom palette", "Sticky notes").
- **Files:** `lib/server/classrooms.ts` (queries), `app/(app)/actions/classrooms.ts`, `app/(app)/page.tsx`, `components/classrooms/new-classroom-dialog.tsx`, `components/classrooms/color-picker.tsx`, `components/shell/sidebar.tsx`.
- **Data:** uses `classrooms`.
- **AI calls:** none.
- **UI:** sticky notes on paper (not in a panel) in the classroom's colour; palette picker shows exactly 8 swatches, no custom colour; delete behind a confirm dialog (shadcn AlertDialog) that says what is removed (Q22); empty state: serif headline + primary "New classroom".
- **Acceptance:** create "Database Fundamentals" in Blue → appears in grid and sidebar with blue tab; rename updates both; delete removes it after confirm; reload keeps state.
- **Tests:** integration: create/rename/delete actions; rejects empty name and colours outside the palette.
- **Playwright smoke #1 (part 1):** create a classroom from the home page.
- **Depends on:** T0.3, T0.4, T0.5

#### T1.2 · Build the classroom page with tabs
- **What & why:** Classroom layout with serif title, highlighter stroke in the classroom colour, and tabs Material · Concepts · Students · Sessions · Progress, each with an empty state (DESIGN "App shell"). Sets `--accent` to the classroom colour for everything inside.
- **Files:** `app/(app)/classrooms/[classroomId]/layout.tsx`, `.../material/page.tsx`, `.../concepts/page.tsx`, `.../students/page.tsx`, `.../sessions/page.tsx`, `.../progress/page.tsx`, `components/classrooms/tabs.tsx`.
- **Data:** none new.
- **AI calls:** none.
- **UI:** Display serif title; H1 highlighter in classroom colour; secondary buttons swipe in the classroom colour; tabs are plain Inter with `--line` underline.
- **Acceptance:** clicking a sticky note opens `/classrooms/:id/material`; each tab renders its empty state; accent matches the classroom in both themes; unknown ID → 404.
- **Tests:** component test that `--accent` resolves to the classroom's hex.
- **Depends on:** T1.1

#### T1.3 · Upload material files to a classroom
- **What & why:** Multipart upload route that validates type and size, stores the file under `data/uploads/`, creates a `materials` row, and lists material with status on the Material tab (SPEC §1 "Material types"; BUILD-PLAN M1).
- **Files:** `app/api/classrooms/[classroomId]/material/route.ts`, `lib/server/files.ts`, `lib/material/fileKinds.ts` (extension → kind), `components/material/upload-dropzone.tsx`, `components/material/material-list.tsx`.
- **Data:** adds `materials`.
- **AI calls:** none.
- **UI:** dropzone on a white panel with `--line` dashed border; rows show filename, kind icon (Lucide), status, error; "uploading…" state; rejected type shows inline error.
- **Acceptance:** upload a PDF and a `.sql` or `.py` file → two rows with status `uploaded`; a `.exe` is rejected with a message; files exist on disk.
- **Tests:** `fileKinds` maps extensions (pdf, docx, pptx, txt, md, common code extensions per Q23) and rejects others; route integration with a fixture file.
- **Depends on:** T1.2

#### T1.4 · Extract text from PDF, text, and code
- **What & why:** After upload, extract text (PDF by page; txt/md/code as-is, by line ranges), split into `material_chunks` with locators, and mark the material `extracted` (SPEC §6 "Material parsing").
- **Files:** `lib/server/material/extract.ts` (dispatcher), `lib/server/material/pdf.ts` (e.g. `unpdf`), `lib/server/material/plain.ts`, `lib/material/chunk.ts` (pure splitter: ~1,500 chars, never across pages).
- **Data:** adds `material_chunks`; sets `materials.status`, `char_count`.
- **AI calls:** none.
- **UI:** status moves uploaded → extracting → extracted (poll every 1 s while extracting); failures show the error with a "Retry" text button.
- **Acceptance:** a 20-page text PDF yields ≥ 20 chunks each with a `page` locator; a code file keeps indentation exactly; a scanned (image-only) PDF ends `failed` with "no text found" (vision arrives in M7).
- **Tests:** `chunk.ts` boundaries (no empty chunks, respects page breaks, stable ordinals); PDF extractor against a 3-page fixture.
- **Depends on:** T1.3

#### T1.5 · Extract text from docx and pptx
- **What & why:** Add Office parsers so docs and slides become chunks (slides keep a `slide` locator) (SPEC §6).
- **Files:** `lib/server/material/docx.ts` (e.g. `mammoth`), `lib/server/material/pptx.ts` (e.g. `officeparser` or unzip + slide XML).
- **Data:** none new.
- **AI calls:** none.
- **UI:** same list/status as T1.4.
- **Acceptance:** a 10-slide deck yields chunks with slides 1–10 in order, including speaker notes if present; a docx keeps heading order.
- **Tests:** fixture docx and pptx produce expected first/last chunk text.
- **Depends on:** T1.4

#### T1.6 · View extracted text and delete material
- **What & why:** A material viewer drawer showing extracted text chunk by chunk with page/slide labels, and deleting material (removes file, chunks, and its concept sources). This is also the target of report links in M5 (SPEC §5 "linked to the source material").
- **Files:** `components/material/material-viewer.tsx` (shadcn Sheet), `app/(app)/classrooms/[classroomId]/material/[materialId]/page.tsx` (deep-linkable, `?chunk=` scrolls to and highlights a chunk), delete action.
- **Data:** none new.
- **AI calls:** none.
- **UI:** white panel, Small labels "Page 3", monospace for code; the `?chunk=` target gets a highlighter band in the classroom colour.
- **Acceptance:** open the PDF → text by page; open `?chunk=<id>` → scrolled to and highlighted; delete → row, file, and chunks gone.
- **Tests:** delete cascades chunks; viewer renders locator labels.
- **Playwright smoke #1 (part 2):** upload PDF + code file → open viewer → see text.
- **Depends on:** T1.4

---

### M2 · Concept list

**Done when:** uploading material produces a concept list you can edit, and adding a second PDF merges new concepts in.

#### T2.1 · Build the editable concept list
- **What & why:** Concepts/subtopics tables and a Concepts tab where the Teacher can add, remove, rename, and reorder concepts and subtopics by hand (SPEC §1 "Concept list"). Built before AI so edits and the tombstone/`edited` flags exist from the start.
- **Files:** `db/schema.ts` (+ migration), `lib/server/concepts.ts`, `app/(app)/classrooms/[classroomId]/concepts/actions.ts`, `components/concepts/concept-list.tsx`, `components/concepts/concept-row.tsx` (inline edit), drag reorder (e.g. `dnd-kit`) with keyboard up/down fallback.
- **Data:** adds `concepts`, `subtopics`, `concept_sources`.
- **AI calls:** none.
- **UI:** white panel list, numbered rows, subtopics indented in Small; inline rename on click; hover row `--panel-hover`; delete via row menu (soft delete = `deleted_at`); reorder animates 150ms (instant with reduced motion); empty state serif headline.
- **Acceptance:** add 3 concepts with subtopics, rename one, reorder, delete one → reload shows exactly that; renamed rows have `edited=true`; deleted rows hidden but kept as tombstones.
- **Tests:** reorder keeps positions contiguous; rename sets `edited`; delete sets `deleted_at` (no hard delete).
- **Depends on:** T1.2

#### T2.2 · Extract concepts from material with strong model 🔐
- **What & why:** When a classroom's first material finishes extracting, run A1 to produce concepts with subtopics and source chunks; show progress and a "Re-run" action when the list is empty (SPEC §1; "Model tiers": strong at upload).
- **Files:** `lib/server/ai/jobs/extractConcepts.ts`, `lib/server/ai/prompts/extractConcepts.ts`, `lib/server/concepts/runExtraction.ts` (budgeting: per-material fallback when over token budget), trigger in `lib/server/material/extract.ts` on success, `components/concepts/extraction-status.tsx`.
- **Data:** writes `concepts` (`origin='ai'`), `subtopics`, `concept_sources`; sets `materials.concepts_status`.
- **AI calls:** **A1, strong.** Job: list the key concepts a learner must be able to teach, each with subtopics, citing chunk IDs. Input `ExtractConceptsInput`; output `ExtractConceptsOutput` (Zod-validated; unknown chunk IDs dropped).
- **UI:** "Reading your material…" status row with Thinking-style subtle pulse (fade only, no bounce); errors show a text button "Try again".
- **Acceptance:** upload a 20-page PDF → concept list shows ≥ 5 concepts, each with ≥ 1 subtopic and ≥ 1 source chunk; clicking a concept's source opens the viewer at that chunk; with `AI_MOCK=1` the fixture list appears.
- **Tests:** prompt builder includes all chunk IDs within budget; output post-processing drops invalid chunk IDs and empty titles; integration with mock model writes rows in order.
- **🔐 Secrets:** server-side only via `runJob`.
- **Depends on:** T2.1, T1.4, T0.7

#### T2.3 · Merge concepts from new material without losing edits 🔐
- **What & why:** When more material is added to a classroom that already has concepts, run A2 for proposals and apply them with a pure merge that never overwrites `edited` rows, never revives tombstones (Q17), and appends new concepts at the end (SPEC §1 "merged … without wiping the teacher's edits").
- **Files:** `lib/concepts/merge.ts` (pure), `lib/server/ai/jobs/mergeConcepts.ts`, `lib/server/ai/prompts/mergeConcepts.ts`, extraction trigger chooses A1 vs A2.
- **Data:** inserts `concepts`, `subtopics`, `concept_sources`; no updates to edited or deleted rows.
- **AI calls:** **A2, strong.** Job: given the existing list (with IDs and deleted flags) and new chunks, propose only genuinely new concepts/subtopics and extra sources. Input/Output as in A2.
- **UI:** new concepts get a small "New" label (Label style) until the Teacher views the tab.
- **Acceptance:** upload PDF 1 → rename a concept, delete another, reorder → upload PDF 2 on a related topic → new concepts appear at the end, renamed title unchanged, deleted concept not back, order kept.
- **Tests (most important in M2):** `merge.ts` cases: duplicate titles (case/whitespace/plural), proposal for a deleted concept ignored, subtopic added to an edited concept is allowed, positions stay contiguous, idempotent when the same proposals are applied twice.
- **🔐 Secrets:** server-side only.
- **Depends on:** T2.2

---

### M3 · Students

**Done when:** a classroom has 4 Students around a static Harkness table, each with a visible brief (debug view).

#### T3.1 · Build the Blob avatar with five states
- **What & why:** SVG Blob avatar with separate body, eye, mouth, and arm layers and the five states (Idle, Thinking, Hand raised, Confused, Happy) with their motion (DESIGN "Students (avatars)", "Motion"). Blob ships first; other styles are After v1.
- **Files:** `components/avatars/blob-avatar.tsx`, `components/avatars/blob-variants.ts` (shapes; colours pending Q15), `components/avatars/avatar.tsx` (style switch; non-blob styles render a placeholder), `app/(app)/dev/avatars/page.tsx`.
- **Data:** none.
- **AI calls:** none.
- **UI:** Idle slow bob ~3 s loop with per-instance offset; Hand raised arm pops with small overshoot then slow wave; state change 150ms crossfade / face swap; tiny squash on Happy; ✋ badge for hand raised; reduced-motion stops loops and pops. Classroom colour never used on avatars.
- **Acceptance:** dev page shows each variant in all 5 states, light and dark; two avatars side by side don't bob in sync; reduced-motion shows static states.
- **Tests:** component test renders the right face/arm layers for each state.
- **Depends on:** T0.2

#### T3.2 · Seed preset students
- **What & why:** `presets` table seeded with about 6 preset Students (name, Blob variant, persona, knowledge level, voice ID) so a class can start in one click (SPEC §2). Roster content is pending Q15; the seed file shape is fixed now.
- **Files:** `db/schema.ts` (+ migration), `db/seed/presets.ts`, `scripts/seed.ts` (`npm run db:seed`, upsert by stable ID).
- **Data:** adds `presets`, `saved_students` (same shape, used in T3.5).
- **AI calls:** none.
- **UI:** none.
- **Acceptance:** `npm run db:seed` twice → exactly 6 presets; covers all five personas from SPEC §2 and a spread of knowledge levels.
- **Tests:** seed is idempotent; every preset passes the shared `StudentSettings` Zod schema.
- **Depends on:** T3.1, T0.5

#### T3.3 · Draw the static Harkness table
- **What & why:** A flat oval table in gentle perspective on the graph paper with seat positions along the far end and both sides, facing the viewer, for 1 to ~8 Students (DESIGN "Classroom screen"; SPEC §2 "3–5 by default, more allowed").
- **Files:** `components/classroom/harkness-table.tsx`, `lib/seats.ts` (pure: N → seat coordinates and scale).
- **Data:** none.
- **AI calls:** none.
- **UI:** table drawn in `--panel` with 1px `--line` outline, no illustrated room; avatars scale slightly smaller toward the far end; works in light and dark; responsive down to 1024px wide.
- **Acceptance:** 3, 4, 5, and 8 Students are evenly spaced with no overlap; far-end seats render behind side seats.
- **Tests:** `seats(n)` returns n distinct positions, symmetric left/right, within bounds.
- **Depends on:** T3.1

#### T3.4 · Seat students in a classroom
- **What & why:** Students tab to add Students from presets or saved students, remove them, and reorder seats, with a one-click default class (SPEC §2; default roster pending Q16). Shows the table preview from T3.3.
- **Files:** `lib/server/students.ts`, `app/(app)/classrooms/[classroomId]/students/actions.ts`, `components/students/student-picker.tsx`, `components/students/student-card.tsx`, `.../students/page.tsx`.
- **Data:** adds `students` (copies of the source's settings).
- **AI calls:** none here (brief generation hooks in at T3.7).
- **UI:** table preview on paper above a white panel list of plain Student cards (not sticky notes); "Add students" popover with preset cards; persona and level as Small labels.
- **Acceptance:** add 4 presets → table shows 4 Blobs; remove one → 3; reload keeps seats; adding the same preset twice creates two independent Students.
- **Tests:** seating actions keep `seat_index` contiguous; copying a preset copies all fields.
- **Depends on:** T3.2, T3.3, T1.2

#### T3.5 · Customize students and save custom students
- **What & why:** Edit dialog for name, persona, persona notes, knowledge level slider (beginner → advanced), Blob variant, and voice ID (picker UI arrives in M6); "Save to my students" stores it in `saved_students`; the sidebar's Saved students page lists and edits them (SPEC §2 settings table).
- **Files:** `components/students/student-editor.tsx`, `app/(app)/students/page.tsx`, `lib/server/savedStudents.ts`, `lib/studentSettings.ts` (shared Zod schema).
- **Data:** writes `students`, `saved_students`.
- **AI calls:** none.
- **UI:** shadcn Dialog on `--panel`; slider labelled Beginner … Advanced; persona select with the five SPEC personas; voice field is a plain select of IDs from config until T6.6 (Q15).
- **Acceptance:** make a "beginner skeptic" → saved → appears on Saved students → add it to a second classroom; editing the classroom copy does not change the saved one (Q19).
- **Tests:** settings schema (name required, level 0–100); save/copy round-trip.
- **Depends on:** T3.4

#### T3.6 · Upload a photo avatar with fallback states
- **What & why:** Let the Teacher upload any photo as an avatar; photos use the fallback: idle image plus ✋ badge for hand raised and a reaction bubble (… / ? / ✓) for Thinking, Confused, Happy (DESIGN "Expression states").
- **Files:** `components/avatars/photo-avatar.tsx`, `app/api/avatars/route.ts` (upload to `data/uploads/avatars/`, served via `app/api/avatars/[file]/route.ts`), editor update.
- **Data:** `avatar = { style: "photo", path }`.
- **AI calls:** none.
- **UI:** round-cropped image with 1px `--line` ring; bubble pops in 150ms (instant with reduced motion).
- **Acceptance:** upload a JPG → Student shows the photo at the table; dev avatars page shows all 5 photo states with correct badges/bubbles; non-image uploads rejected.
- **Tests:** state → badge/bubble mapping.
- **Depends on:** T3.5

#### T3.7 · Generate student briefs with strong model 🔐
- **What & why:** Run A3 for each seated Student to write what they know and are confused about at their level, store it with an inputs hash, regenerate when the Student or classroom changes, and expose a debug view (SPEC §2 "What students know"; GLOSSARY "Student brief"; BUILD-PLAN M3 done-when).
- **Files:** `lib/server/ai/jobs/writeStudentBrief.ts`, `lib/server/ai/prompts/studentBrief.ts`, `lib/briefHash.ts` (pure), `lib/server/briefs.ts` (ensureBriefs(classroomId): generate missing/stale in parallel, max 3 concurrent), `components/students/brief-debug.tsx` (shown with `?debug=1`).
- **Data:** adds `student_briefs`.
- **AI calls:** **A3, strong.** Job: from the concept list and material digest, write this Student's knowledge and confusions scaled to knowledge level and persona, plus a ≤120-word digest for live use. Input `StudentBriefInput`; output `StudentBrief`.
- **UI:** small "Preparing…" label under a Student whose brief is pending; debug drawer shows knows / confusedAbout / sample questions / digest.
- **Acceptance:** classroom with 4 Students → 4 briefs; a beginner's brief lists more confusions than an advanced Student's; changing a Student's level marks only that brief stale and regenerates it; with `?debug=1` each brief is visible.
- **Tests:** `briefHash` changes when settings or concept list change and not when seat order changes; `ensureBriefs` only regenerates stale ones (mock model).
- **🔐 Secrets:** server-side only.
- **Depends on:** T3.4, T2.2

---

### M4 · Live session, text only ⚠️ riskiest

**Done when:** you can teach a 5-minute Guided session by typing, and it *feels* like a class: hands go up at sensible moments and Students hint at mistakes.

#### T4.1 · Build session setup and create sessions
- **What & why:** "Start session" screen: Guided/Open as sticky-note choice cards, timer 5/10/15, and (Guided) a concept picker with a suggested count for the timer; creates the session and its snapshots, makes sure briefs are ready, and opens the live screen (SPEC §3 "Starting a session"; DESIGN "Sticky notes").
- **Files:** `app/(app)/classrooms/[classroomId]/sessions/new/page.tsx`, `components/session/mode-choice.tsx`, `components/session/timer-choice.tsx`, `components/session/concept-picker.tsx`, `lib/session/suggestConceptCount.ts` (pure; constants pending Q7), `lib/server/sessions.ts` (`createSession`), `db/schema.ts` (+ migration).
- **Data:** adds `sessions`, `session_concepts`, `session_students`, `session_events`, `questions` (tables created here; writes only `sessions`, snapshots, and `session_started`).
- **AI calls:** none directly; calls `ensureBriefs` (A3) and waits if any are missing.
- **UI:** two sticky notes in the classroom colour, seeded tilt, straighten on hover, selected one gets a 2px `--ink` outline; segmented control for timer; concept checklist with "Suggested: N for 10 min" Small text and a "Use suggestion" text button; primary "Start" button.
- **Acceptance:** pick Guided, 5 min, concepts 1 and 3 → lands on `/live/:id`; DB has session with `timer_ends_at = start + 5 min`, two `session_concepts` with snapshots, one `session_students` per seated Student; Open mode hides the picker; cannot start with zero Students or (Guided) zero concepts.
- **Tests:** `suggestConceptCount` per timer value; `createSession` writes snapshots and `session_started`.
- **Depends on:** T2.1, T3.4, T0.4

#### T4.2 · Implement the live session reducer
- **What & why:** The pure state machine for the live loop: phases, per-question states, 45 s hand expiry, timer zero (no new hands), call-on only for raised hands, next message = answer, follow-up queue, Guided concept index (see [state machine](#live-session-state-machine); SPEC §3–4). No UI or network, so it can be built in parallel with M1–M3.
- **Files:** `lib/session/machine.ts`, `lib/session/types.ts`, `lib/session/tuning.ts` (`HAND_EXPIRY_MS = 45_000`; other knobs pending Q2–Q6).
- **Data:** none (defines event payload types used by T4.3).
- **AI calls:** none (emits `effects: { type: "runReview" | "runJudge" | "persist" | ... }`).
- **UI:** none.
- **Acceptance:** all rules in the state-machine table are covered by passing tests; reducer replaying the saved event list reproduces the same state.
- **Tests (heaviest unit suite in the project):** hand raised at t=0 and not called → lowered at 45 s exactly, not at 44.9 s; at timer zero a `reviewReturned` with candidates raises nothing; existing hands and queued follow-ups stay in play after timer zero (SPEC §3); calling on a non-raised Student is ignored; message after call-on is tagged `answer`; unresolved judgement queues one follow-up; Student never has two open questions; replay determinism.
- **Depends on:** T0.1

#### T4.3 · Persist session events and rehydrate on reload
- **What & why:** Append-only event endpoint that assigns `seq`, validates payloads with Zod, mirrors question-related events into `questions`, and a loader that returns the session + events so the client replays them after a reload ("Every event is saved to the database", BUILD-PLAN M4; Q9 for abandoned sessions).
- **Files:** `app/api/sessions/[sessionId]/events/route.ts` (POST append, GET list), `lib/server/sessionEvents.ts`, `lib/session/eventSchemas.ts` (shared Zod).
- **Data:** writes `session_events`, `questions`.
- **AI calls:** none.
- **UI:** none.
- **Acceptance:** post 20 mixed events → `seq` 1–20 with no gaps; a `hand_raised` creates a `questions` row and `answer_judged` updates it; reloading the live page restores hands, transcript, and timer.
- **Tests:** seq is monotonic under concurrent posts; invalid payload → 400; question mirroring per event type; events refused after `session_ended` (except server report events).
- **Depends on:** T4.1, T4.2

#### T4.4 · Build the live classroom screen with mocked events
- **What & why:** The classroom screen layout driven by the reducer: slim top bar, Harkness table with live avatar states, bottom dialogue box (portrait, name, typed-out text), question stack (bottom-right) opening the full transcript, and the text input in the dialogue area (SPEC §3 "The classroom screen"; DESIGN "Classroom screen"). A dev panel injects fake events so the screen is built before AI is wired.
- **Files:** `app/(live)/live/[sessionId]/page.tsx`, `components/classroom/top-bar.tsx`, `components/classroom/dialogue-box.tsx`, `components/classroom/question-stack.tsx`, `components/classroom/transcript-drawer.tsx`, `components/classroom/teacher-input.tsx`, `components/classroom/use-live-session.ts` (reducer + effect runner), `components/classroom/dev-event-panel.tsx` (`?debug=1`).
- **Data:** reads session, snapshots, events.
- **AI calls:** none yet.
- **UI:** no sidebar; graph paper is the room; top bar shows classroom name with colour tab, concept slot, timer slot, ✕ end; dialogue box slides up 200ms, portrait pops in, text types out (instant with reduced motion); folds into the question stack when the Teacher starts typing; hover on an avatar shows its name; raised hands show the avatar's Hand raised state + ✋ badge; light and dark.
- **Acceptance:** with the dev panel: raise a hand → avatar animates and badge appears; click it → dialogue box shows the question; start typing → box folds into stack; open stack → full transcript; Enter sends a message to the transcript.
- **Tests:** component tests: dialogue box folds on input focus; question stack count matches answered/asked questions.
- **Depends on:** T4.2, T3.3, T0.2

#### T4.5 · Add the timer and Guided concept bar
- **What & why:** Countdown from `timer_ends_at`, `timer_zero` event at 0 with the "Time's up: no new questions" state and the end button becoming primary; Guided mode shows "Concept i/N: title" and advances via `advanceConcept()` (SPEC §3 "Timer and ending", "Modes"; DESIGN "Top bar"). How advancing is triggered is pending Q1; ship manual next/previous controls in the top bar as the interim trigger.
- **Files:** `lib/session/timer.ts` (pure: remaining, zero detection, drift-safe from server time), `components/classroom/timer.tsx`, `components/classroom/concept-bar.tsx`.
- **Data:** writes `concept_changed`, `timer_zero`; updates `sessions.current_concept_index`, `timer_zero_at`.
- **AI calls:** none.
- **UI:** timer in tabular numerals; at 0 the bar text changes and End switches from secondary to primary (`--ink` fill); concept text truncates with tooltip.
- **Acceptance:** 5-minute session counts down from 05:00; at 00:00 the label shows, `timer_zero` saved once, and End is primary; reloading after zero keeps the zero state; Guided next/previous updates the label and saves `concept_changed`.
- **Tests:** `timer.ts` with fake clocks (exactly one zero event, survives tab sleep/resume, clock skew).
- **Depends on:** T4.4, T4.1

#### T4.6 · Run the class review after each message 🔐
- **What & why:** After each Teacher message, call A4 with the compact context and get per-Student hand-raise candidates and questions (SPEC §4 "When students raise their hands"; "Model tiers": fast, live). One review in flight; text arriving meanwhile is coalesced into the next review. Students show Thinking during the call.
- **Files:** `app/api/sessions/[sessionId]/review/route.ts`, `lib/server/ai/jobs/classReview.ts`, `lib/server/ai/prompts/classReview.ts`, `lib/server/session/context.ts` (picks excerpts via `concept_sources`, builds transcript window, digests), `lib/session/reviewQueue.ts` (pure coalescing).
- **Data:** writes `review_completed`.
- **AI calls:** **A4, fast.** Job: decide which Students want to ask now and write their questions in persona and at their level; flag wrong/unclear/skipped statements against the excerpts; questions about mistakes must hint, never correct or give the answer. Input `ClassReviewInput`; output `ClassReviewOutput`. Timeout 6 s → empty candidates.
- **UI:** all Students without a raised hand switch to Thinking for the call's duration (150ms crossfade).
- **Acceptance:** send "Primary keys can contain duplicates" in a databases classroom → review returns an issue of kind `wrong` and ≥ 1 candidate with `isHint=true` within 4 s; `review_completed` saved with latency and model; sending 3 messages quickly produces at most 2 reviews.
- **Tests:** `reviewQueue` coalescing; `context.ts` stays within token budget and includes current-concept chunks first (Guided); prompt snapshot test (stable prefix ordering); route with mock model; skipped entirely after timer zero.
- **🔐 Secrets:** server-side only; the client sends only session ID and event IDs, never prompts or keys.
- **Depends on:** T3.7, T4.3

#### T4.7 · Apply the hand-raise policy and show hands
- **What & why:** Pure policy that turns A4 candidates into actual raised hands: random draw weighted by `urge` and trigger (more likely for wrong/unclear/skipped/pause), skip Students who already have an open question, no new hands at timer zero (queued follow-ups still allowed), caps per review and per student from class energy (SPEC §3); then raise them in the UI with the 45 s expiry (SPEC §4 "Hands go up at random moments, more often when…").
- **Files:** `lib/session/handRaisePolicy.ts` (pure, seeded RNG injected), wiring in `use-live-session.ts`.
- **Data:** writes `hand_raised`, `hand_lowered` (expiry).
- **AI calls:** none (consumes A4).
- **UI:** hand-raise pop + wave; ✋ badge; staggered by 300–900ms when several go up so they don't rise in sync; quiet lowering (150ms fade, no sound).
- **Acceptance:** wrong statement → a hand goes up most of the time; neutral filler ("okay so") → usually no hands; an ignored hand drops after 45 s and is saved as `expired`.
- **Tests:** with a fixed seed: `wrong` trigger at urge 0.9 raises ≥ 90% over 1,000 runs; `pause` at urge 0.2 raises rarely; already-raised Student never raised again; cap respected; zero hands when `timerZero`.
- **Depends on:** T4.6, T4.4

#### T4.8 · Call on a student and capture the answer
- **What & why:** Clicking a Student with a raised hand calls on them: their question appears in the dialogue box (typed out), the question becomes `called_on`, and the Teacher's next message is saved as the answer (SPEC §4 "Calling on students"; GLOSSARY "Call on").
- **Files:** `components/classroom/harkness-table.tsx` (click targets on raised hands only), `use-live-session.ts`, `components/classroom/teacher-input.tsx` (placeholder "Answer Ben…").
- **Data:** writes `called_on`, `student_spoke`, `teacher_utterance` with `role: "answer"`.
- **AI calls:** none.
- **UI:** cursor pointer and focus ring (`--focus`) only on raised hands; dialogue box with portrait and name; input placeholder names the Student; keyboard: Tab to a raised hand, Enter to call on.
- **Acceptance:** click a raised hand → question shown, `called_on` saved; type an answer → saved as `answer` linked to the question; clicking a Student without a hand does nothing.
- **Tests:** component test for click → reducer action; keyboard call-on works.
- **Depends on:** T4.7

#### T4.9 · Judge answers live 🔐
- **What & why:** After the answer is sent, call A5 to judge whether it resolved the Student's question; the avatar shows Happy or Confused, and the result is saved (SPEC §4 "Follow-ups": answers are judged in real time; "Model tiers": fast).
- **Files:** `app/api/sessions/[sessionId]/judge/route.ts`, `lib/server/ai/jobs/judgeAnswer.ts`, `lib/server/ai/prompts/judgeAnswer.ts`.
- **Data:** writes `answer_judged`; updates `questions.live_*`, `status`.
- **AI calls:** **A5, fast.** Job: from the Student's point of view at their level, did this answer resolve the question, and if not, what's still confusing; also flag if the answer contradicts the material. Input `JudgeAnswerInput`; output `JudgeAnswerOutput`. Timeout 5 s → resolved with `confidence: 0` and an error logged.
- **UI:** Happy (with tiny squash) for 2 s then Idle; Confused stays until the follow-up; photo avatars show ✓ / ? bubble.
- **Acceptance:** a correct, clear answer → Happy and `resolved=true`; "I'm not sure, let's move on" → Confused, `resolved=false`, `stillConfusedAbout` set.
- **Tests:** route with mock model updates the question; timeout path; the Teacher's answer is also queued for a normal review (A4).
- **🔐 Secrets:** server-side only.
- **Depends on:** T4.8

#### T4.10 · Ask follow-ups at the next natural break
- **What & why:** An unresolved answer queues a follow-up for that Student; at the next natural break it is passed to A4 as a pending follow-up, which re-asks from a different angle, and the policy raises it with priority (SPEC §4 "Follow-ups"; GLOSSARY "Follow-up"). "Natural break" is computed in code; the exact definition is pending Q4 — interim: the next review after the Teacher's answer where no other hand is raised.
- **Files:** `lib/session/naturalBreak.ts` (pure), `lib/session/machine.ts` (follow-up queue), `lib/server/ai/prompts/classReview.ts` (pending follow-up section), `handRaisePolicy.ts` (follow-ups bypass the random draw).
- **Data:** writes `follow_up_queued`, then `hand_raised` with `parentQuestionId`.
- **AI calls:** A4 (fast) with `pendingFollowUps` filled; output candidate has `trigger: "follow_up"`, `followUpOf`.
- **UI:** the Confused Student raises their hand again at the break; dialogue shows the new wording.
- **Acceptance:** give a vague answer → Student turns Confused → after the next message with no other hands, the same Student raises a hand and asks a differently worded question; it links to the original in `questions.parent_question_id`. Confusion still open when the session ends stays `unresolved` for the report.
- **Tests:** `naturalBreak` truth table; follow-up never raised while another hand is up (interim rule); follow-up not raised after timer zero (Q5); only one follow-up pending per Student.
- **Depends on:** T4.9

#### T4.11 · Make students hint at mistakes, never answer
- **What & why:** Tighten A4 so questions about wrong statements hint that something's off and nudge toward the right idea without stating it or flatly correcting (SPEC §4 "Hinting at mistakes"). Add an offline eval so the rule can be checked whenever the prompt or model changes.
- **Files:** `lib/server/ai/prompts/classReview.ts` (hint rules + 3 good/bad examples), `scripts/eval/hints.ts`, `scripts/eval/fixtures/hints/*.json` (≥ 10 wrong statements across 3 subjects with the correct fact).
- **Data:** none.
- **AI calls:** A4 (fast) under test; the eval's grader uses the strong tier to judge "does this question reveal the correct fact?" (`{ leaksAnswer: boolean; isHint: boolean; reason: string }`). Eval only, never in the app.
- **UI:** none.
- **Acceptance:** `npm run eval:hints` reports ≥ 90% hint rate and ≤ 1 leak across fixtures, three runs in a row; results written to `scripts/eval/out/`.
- **Tests:** prompt contains the hint rules and examples (snapshot); eval script runs against `AI_MOCK` in CI.
- **🔐 Secrets:** the eval runs server-side in Node and reads `.env.local`; it never runs in the browser.
- **Depends on:** T4.6

#### T4.12 · End the session
- **What & why:** The ✕ / End button asks for confirmation, saves `session_ended`, sets status `ended`, stops reviews and timers, and routes to the report page, which shows a "Report coming" placeholder until M5 (SPEC §3 "The teacher … ends the session whenever they're ready").
- **Files:** `components/classroom/end-session-dialog.tsx`, `lib/server/sessions.ts` (`endSession`), `app/(app)/classrooms/[classroomId]/sessions/[sessionId]/report/page.tsx` (placeholder).
- **Data:** writes `session_ended`; `sessions.ended_at`, `status='ended'`.
- **AI calls:** none (M5 hooks scoring here).
- **UI:** AlertDialog; End is secondary before timer zero and primary after; any raised hands lower silently on end.
- **Acceptance:** end early → confirm → report placeholder; DB `status=ended`; back-navigating to `/live/:id` redirects to the report.
- **Tests:** `endSession` idempotent; events after end rejected.
- **Playwright smoke #2:** start a Guided 5-min session (mock AI), send messages, a hand rises, call on it, answer, end.
- **Depends on:** T4.5, T4.3

#### T4.13 · Tune the class until it feels like a class
- **What & why:** Run real 5-minute Guided sessions by typing and tune prompts and `tuning.ts` knobs until hands rise at sensible moments and hints work (BUILD-PLAN M4 done-when). Add a dev overlay that shows each review's issues, candidates, urges, the policy's draw, and latency.
- **Files:** `components/classroom/review-debug-overlay.tsx` (`?debug=1`), `lib/session/tuning.ts`, `scripts/session-cost.ts` (sums tokens per session from `data/ai-calls.jsonl`), notes in `docs/OPEN-QUESTIONS.md` for any new questions.
- **Data:** none new.
- **AI calls:** A4, A5 (fast), real models.
- **UI:** overlay is a plain panel in a corner, debug only.
- **Acceptance (the M4 done-when):** three scripted 5-minute sessions (one clean, one with 3 planted mistakes, one rambling/unclear): ≥ 2 of 3 planted mistakes draw a hinting question; the clean session gets some questions but not a hand after every message; no Student gives away an answer; p50 review latency ≤ 2 s; per-session cost recorded.
- **Tests:** none new; record results in the PR description.
- **Depends on:** T4.10, T4.11, T4.12

---

### M5 · Scoring and report

**Done when:** ending a session shows a report whose gaps and mistakes match what actually happened.

#### T5.1 · Score a session with strong model 🔐
- **What & why:** Build A6 and the pure scoring math: per-metric scores, Guided vs Open coverage, resolving confusion from per-question scores, weighted overall (30/25/30/15), per-question scores and feedback, gaps, mistakes, and per-concept strength (SPEC §5).
- **Files:** `lib/server/ai/jobs/scoreSession.ts`, `lib/server/ai/prompts/scoreSession.ts`, `lib/server/scoring/buildInput.ts` (events → transcript, questions, excerpts), `lib/scoring/coverage.ts`, `lib/scoring/overall.ts`, `lib/scoring/resolving.ts` (pure), `db/schema.ts` (+ migration).
- **Data:** adds `reports`, `concept_strength`; updates `questions.final_score`, `final_feedback`.
- **AI calls:** **A6, strong.** Job: compare the Teacher's statements with the material for accuracy; mark each in-scope subtopic explained 0/0.5/1; judge clarity for the Students' levels (Q12); score each question's answer with "what could have been clearer"; list gaps and mistakes with chunk IDs; rate each touched/in-scope concept strong/okay/weak. Input `ScoreSessionInput`; output `ScoreSessionOutput`.
- **UI:** none (T5.3).
- **Acceptance:** scoring a fixture session writes one report, per-question scores for every asked question, and one `concept_strength` row per in-scope (Guided) or touched (Open) concept.
- **Tests:** `overall` weights sum to 1 and match SPEC; Guided coverage uses only chosen concepts; Open coverage ignores untouched concepts and counts unexplained subtopics inside touched ones (the SPEC supply-and-demand/elasticity example as a test); `resolving` handles zero questions (Q13) and expired hands (Q13); invalid chunk IDs dropped.
- **🔐 Secrets:** server-side only.
- **Depends on:** T4.3, T0.7

#### T5.2 · Run scoring when the session ends
- **What & why:** Ending a session kicks off A6 on the server (status `scoring` → `scored` or `scoring_failed`), the report page polls status, and failures offer Retry (SPEC §3 "The report is generated when the teacher ends the session").
- **Files:** `lib/server/sessions.ts` (`endSession` starts scoring without blocking the response), `app/api/sessions/[sessionId]/report/route.ts` (GET status/report, POST retry).
- **Data:** writes `report_completed` / `report_failed`; `sessions.status`.
- **AI calls:** A6 (strong).
- **UI:** report page "Grading your class…" state with a calm fade; error state with Retry text button.
- **Acceptance:** end a session → report appears without manual refresh; kill the network during scoring → `scoring_failed` → Retry succeeds; scoring never runs twice concurrently for one session.
- **Tests:** status transitions; double-retry guarded.
- **Depends on:** T5.1, T4.12

#### T5.3 · Build the session report page
- **What & why:** Show the overall score, metric breakdown, every question (who asked, the answer, score, what could have been clearer, resolved/unresolved/expired), gaps, and mistakes (SPEC §5 "Session report").
- **Files:** `app/(app)/classrooms/[classroomId]/sessions/[sessionId]/report/page.tsx`, `components/report/score-hero.tsx`, `components/report/metric-breakdown.tsx`, `components/report/question-list.tsx`, `components/report/gaps-list.tsx`, `components/report/mistakes-list.tsx`.
- **Data:** reads `reports`, `questions`, `session_*`.
- **AI calls:** none.
- **UI:** overall score in Instrument Serif Display (the one serif number in the app); H1 with highlighter in classroom colour; metrics as plain bars in `--ink` with weight labels; question rows with Student portrait (Idle state, small); white panels; Label-style section headers; light and dark.
- **Acceptance:** a session where the Teacher said one planted mistake and skipped one subtopic shows that mistake under Mistakes and that subtopic under Gaps; every asked question listed with a score; unresolved follow-ups marked.
- **Tests:** component tests for empty states (no questions, no mistakes).
- **Playwright smoke #3:** end session (mock AI) → report renders all sections.
- **Depends on:** T5.2

#### T5.4 · Link gaps and mistakes to the material
- **What & why:** Each gap and mistake links to the material chunk that supports it, opening the material viewer scrolled to and highlighting that chunk (SPEC §5 "linked to the source material").
- **Files:** `components/report/source-link.tsx`, reuses `material-viewer.tsx` (`?chunk=`).
- **Data:** reads `material_chunks`.
- **AI calls:** none.
- **UI:** text button "See in material (p. 4)" with highlighter hover; target chunk highlighted in classroom colour.
- **Acceptance:** clicking a gap's link opens the right file at the right page; a deleted material shows "source removed" instead of a broken link.
- **Tests:** link builder handles page/slide/line locators and missing chunks.
- **Depends on:** T5.3, T1.6

#### T5.5 · Add a scoring quality eval
- **What & why:** Fixture transcripts with planted mistakes, gaps, and unresolved questions, and a script that runs A6 and checks the report finds them; run it whenever the scoring prompt or model changes (SPEC §5; M5 done-when).
- **Files:** `scripts/eval/scoring.ts`, `scripts/eval/fixtures/scoring/*.json` (≥ 4: Guided clean, Guided with 2 mistakes + 1 gap, Open touched-only, Open with skipped subtopic).
- **Data:** none.
- **AI calls:** A6 (strong) under test.
- **UI:** none.
- **Acceptance:** `npm run eval:scoring` finds ≥ 90% of planted mistakes and gaps with ≤ 1 false mistake per fixture; overall score varies ≤ 5 points across 3 runs of the same fixture.
- **Tests:** script runs against `AI_MOCK`.
- **🔐 Secrets:** Node-only script reading `.env.local`.
- **Depends on:** T5.1

---

### M6 · Voice

**Done when:** you can run a whole session hands-free.

#### T6.1 · Capture teacher speech with live captions
- **What & why:** A `useSpeechRecognition` hook on the Web Speech API (continuous, interim results, auto-restart when the browser stops it) with live captions in the dialogue area and a mic toggle; typing remains available (SPEC §4 "Teaching input"; DESIGN "Live captions"). Unsupported browsers fall back to text with a notice (Q26).
- **Files:** `components/classroom/use-speech-recognition.ts`, `components/classroom/captions.tsx`, `components/classroom/mic-toggle.tsx`.
- **Data:** none yet (segments saved in T6.2).
- **AI calls:** none.
- **UI:** one-to-two-line caption that fades older words as you go; mic button Lucide `mic` / `mic-off`; permission-denied state explains how to allow the mic.
- **Acceptance:** speaking shows captions within ~0.5 s; recognition survives 5 minutes of continuous talk (auto-restart); denying mic permission falls back to text input.
- **Tests:** hook with a fake `SpeechRecognition` (restart on `end`, interim vs final handling).
- **Depends on:** T4.4

#### T6.2 · Detect pauses and trigger the class review
- **What & why:** A pure segmenter that turns recognition results with timestamps into utterances ending at a silence threshold; each finished segment becomes a `teacher_utterance` (voice) and triggers A4, or ends the answer when a Student is called on (SPEC §4 "After each pause … the class reviews"). Threshold pending Q6; lives in `tuning.ts`.
- **Files:** `lib/speech/segmenter.ts` (pure), wiring in `use-live-session.ts`.
- **Data:** writes `teacher_utterance` with `input: "voice"`.
- **AI calls:** triggers A4 / A5 (fast).
- **UI:** caption commits (stops fading) when a segment closes; Students go to Thinking.
- **Acceptance:** speak two sentences with a natural short pause between words → one segment; stop talking → one review fires after the threshold; a long monologue without pauses still flushes at a max segment length (tuning).
- **Tests:** synthetic timelines: word gaps below threshold merge, gap above splits, max length flush, interim-only results never create a segment, final after restart doesn't duplicate.
- **Depends on:** T6.1

#### T6.3 · Call on students by saying their name
- **What & why:** When a Student has a raised hand and the Teacher says their name, call on them just like a click (SPEC §4; GLOSSARY "Call on").
- **Files:** `lib/speech/nameMatcher.ts` (pure: normalise, fuzzy match only against Students with raised hands), wiring in the segmenter path.
- **Data:** writes `called_on` with `via: "voice"`.
- **AI calls:** none.
- **UI:** same as click call-on.
- **Acceptance:** with Ben's hand up, saying "Ben, go ahead" calls on Ben and does not trigger a review; saying "Ben" when Ben has no hand does nothing special (normal teaching).
- **Tests:** matcher: case, punctuation, mid-sentence name, two raised Students with similar names, a name that's also a common word (e.g. "Will") only matches at the start of a segment, homophones list per Student optional.
- **Depends on:** T6.2, T4.8

#### T6.4 · Stream student voices from ElevenLabs 🔐
- **What & why:** Server route that takes a question ID, looks up the Student's voice and text on the server, and streams ElevenLabs audio back; the client plays it as it arrives and pauses speech recognition while a Student speaks so their voice isn't transcribed as the Teacher (SPEC §4 "Students' voices"; BUILD-PLAN M6).
- **Files:** `lib/server/tts/elevenlabs.ts`, `app/api/tts/[questionId]/route.ts` (streams `audio/mpeg`), `components/classroom/use-student-voice.ts` (MediaSource or chunked playback, stop/skip).
- **Data:** none (audio not stored).
- **AI calls:** E1 (ElevenLabs TTS streaming).
- **UI:** dialogue box shows the text immediately; a small speaker icon animates while audio plays; mute toggle in top bar.
- **Acceptance:** calling on a Student starts audio in < 1.5 s; the Teacher's mic is paused during playback and resumes after; a Student with no voice ID falls back to text only; network tab shows no ElevenLabs key or URL.
- **Tests:** route rejects unknown question IDs and sessions that ended; voice lookup server-side; client hook pauses/resumes recognition.
- **🔐 Secrets:** `ELEVENLABS_API_KEY` used only in `lib/server/tts/elevenlabs.ts`; the client sends only a question ID, never text or voice ID to an external host.
- **Depends on:** T0.6, T4.8

#### T6.5 · Type out questions in sync with the voice
- **What & why:** The dialogue text types out in time with the audio, using ElevenLabs character timing where available and an estimated rate otherwise (DESIGN "Dialogue box … types out in sync with their ElevenLabs voice").
- **Files:** `lib/speech/typewriter.ts` (pure: alignment or duration → visible character count at time t), `components/classroom/dialogue-box.tsx`.
- **Data:** none.
- **AI calls:** E1 (alignment data, if streamed).
- **UI:** reduced-motion → full text instantly; skipping audio reveals the rest.
- **Acceptance:** the last character appears within ~200ms of the audio ending; muted or no-voice Students type at a steady reading pace.
- **Tests:** `typewriter` with alignment arrays and with duration-only fallback.
- **Depends on:** T6.4

#### T6.6 · Add a voice picker to student settings 🔐
- **What & why:** List ElevenLabs voices through a cached server route and let the Teacher preview and pick one in the Student editor (SPEC §2 "Voice"; BUILD-PLAN M6).
- **Files:** `app/api/voices/route.ts` (GET list, cached 1 h in memory), `app/api/voices/[voiceId]/preview/route.ts`, `components/students/voice-picker.tsx`.
- **Data:** writes `voice_id` on `students` / `saved_students`.
- **AI calls:** E2 (voices list), E1 for preview.
- **UI:** shadcn Combobox with voice names, play-preview icon button per row.
- **Acceptance:** pick a voice, save, call on that Student in a session → that voice speaks.
- **Tests:** route returns only `{ id, name, previewable }` (no account data); cache hit avoids a second upstream call.
- **🔐 Secrets:** ElevenLabs key server-side only.
- **Depends on:** T6.4, T3.5

#### T6.7 · Run a full session hands-free
- **What & why:** End-to-end pass: teach, get hands, call on by name, hear the question, answer by voice, see follow-ups, reach timer zero, end (BUILD-PLAN M6 done-when). Whether ending (and starting) by voice is required is pending Q10; this task fixes gaps found in the pass.
- **Files:** fixes across `use-live-session.ts`, `segmenter.ts`, `use-student-voice.ts`; `tuning.ts`.
- **Data:** none new.
- **AI calls:** A4, A5, E1.
- **UI:** no new components.
- **Acceptance:** a 5-minute session completed without touching keyboard or mouse between Start and timer zero; transcript and events show `input: "voice"` throughout; report generates normally.
- **Tests:** none new; log findings in `docs/OPEN-QUESTIONS.md`.
- **Depends on:** T6.3, T6.5, T4.13

---

### M7 · Whiteboard, outline, and images

**Done when:** you can draw while teaching, and a photo of notes becomes part of the material.

#### T7.1 · Add the Excalidraw whiteboard panel
- **What & why:** A tab on the right edge slides an Excalidraw whiteboard over about two-thirds of the screen; the class shrinks to a strip of mini avatars so raised hands stay visible; Esc or clicking the class closes it. Teacher-only (SPEC §3; DESIGN "Whiteboard").
- **Files:** `components/classroom/whiteboard-panel.tsx` (dynamic import, `ssr: false`), `components/classroom/mini-class-strip.tsx`.
- **Data:** none (scene kept in memory for the session; Q21).
- **AI calls:** none.
- **UI:** slide 180ms ease-out; Excalidraw theme follows app theme; mini avatars keep Hand raised state and are clickable to call on; reduced motion → no slide.
- **Acceptance:** open whiteboard, draw, a hand goes up → visible in the strip → click it to call on; Esc closes and reopening keeps the drawing during the session.
- **Tests:** component test for open/close and Esc.
- **Depends on:** T4.4

#### T7.2 · Upload and display an outline
- **What & why:** An optional outline the Teacher can add to guide what they'll cover, shown during the session (GLOSSARY "Outline"; BUILD-PLAN M7). Scope (per session vs classroom), formats, and whether it affects Students or scoring are pending Q20; interim: attached at session setup, paste or a text/PDF file reusing T1.4 extractors, display-only.
- **Files:** `components/session/outline-input.tsx` (setup screen), `components/classroom/outline-panel.tsx` (collapsible, left edge), `db/schema.ts` (+ migration).
- **Data:** adds `outlines`; `sessions.outline_id`.
- **AI calls:** none.
- **UI:** white panel, collapsible, Small text with headings preserved; hidden when empty.
- **Acceptance:** paste an outline at setup → it shows in the live screen and is collapsible; sessions without one show nothing.
- **Tests:** outline save/load.
- **Depends on:** T4.1, T1.4

#### T7.3 · Turn images and handwritten notes into material 🔐
- **What & why:** Accept image uploads (photos of notes, screenshots, diagrams) and transcribe them with A7 into chunks, which then flow into concept merging like any material (SPEC §1 "Material types"; §6 "Vision model for images and handwriting").
- **Files:** `lib/server/material/image.ts`, `lib/server/ai/jobs/transcribeImage.ts`, `lib/server/ai/prompts/transcribeImage.ts`, `lib/material/fileKinds.ts` (+ png, jpg, webp; HEIC per Q23); scanned PDFs: render pages to images and reuse the same job.
- **Data:** `materials.kind = "image"`; writes `material_chunks` (`locator: { page: 1 }`).
- **AI calls:** **A7, vision tier.** Job: transcribe text and describe diagrams in reading order; mark unreadable. Input `TranscribeImageInput`; output `TranscribeImageOutput`.
- **UI:** image thumbnail in the material list; viewer shows the image beside its transcription.
- **Acceptance:** upload a phone photo of handwritten notes → transcription visible in the viewer → concept list gains concepts from it (via A2); an unreadable photo is marked failed with a clear message.
- **Tests:** mock-model integration writes chunks and triggers merge; size limit enforced before the call.
- **🔐 Secrets:** server-side only; images are sent only to OpenRouter from the server.
- **Depends on:** T1.3, T2.3

---

### M8 · Progress

**Done when:** after 3 sessions, the progress view shows which concepts are weak.

#### T8.1 · Aggregate concept strength and progress data
- **What & why:** Pure functions that turn `concept_strength` rows and reports into the progress view model: concepts taught X of N, a strong/okay/weak rating per concept across sessions, and per-metric series over time (SPEC §5 "Classroom progress"). The cross-session method is pending Q14; implement behind one function so the rule can change in one place.
- **Files:** `lib/scoring/strength.ts` (pure), `lib/server/progress.ts` (queries).
- **Data:** reads `concept_strength`, `reports`, `sessions`, `concepts` (excludes deleted concepts).
- **AI calls:** none (ratings come from A6).
- **UI:** none.
- **Acceptance:** with three scored fixture sessions, the function returns the expected rating per concept and "taught" counts each concept once.
- **Tests:** taught count ignores deleted concepts and counts concepts taught in either mode; series are in date order; concept never taught → "not taught" (not weak).
- **Depends on:** T5.2

#### T8.2 · Build the classroom progress view
- **What & why:** Progress tab: "9 of 15 concepts taught", the concept list with strength chips, and a trend line per metric (SPEC §5; DESIGN: strength at ~25%/~55%/100% of the classroom colour).
- **Files:** `app/(app)/classrooms/[classroomId]/progress/page.tsx`, `components/progress/concept-strength-list.tsx`, `components/progress/metric-trends.tsx` (small SVG line charts or a light chart library).
- **Data:** reads T8.1 output.
- **AI calls:** none.
- **UI:** chips filled with the classroom colour at 25% (weak), 55% (okay), 100% (strong), with text labels so colour isn't the only signal; trend lines in `--ink` with `--line` gridlines; serif empty-state headline before the first session; light and dark.
- **Acceptance:** after 3 sessions where one concept was taught badly each time, that concept shows Weak; counts and trends match the reports.
- **Tests:** component test for chip intensity mapping and empty state.
- **Depends on:** T8.1

#### T8.3 · List session history and open past reports
- **What & why:** Sessions tab lists past sessions (date, mode, length, overall score, status) and opens each report; "Start session" lives here too (SPEC §1 "session history"; BUILD-PLAN M8).
- **Files:** `app/(app)/classrooms/[classroomId]/sessions/page.tsx`, `components/sessions/session-row.tsx`.
- **Data:** reads `sessions`, `reports`.
- **AI calls:** none.
- **UI:** white panel table rows with `--panel-hover`; status label for scoring/failed (with Retry link); primary "Start session" button.
- **Acceptance:** 3 sessions listed newest first; clicking one opens its report; a failed one shows Retry.
- **Tests:** list query ordering and status display.
- **Depends on:** T5.3

---

## After v1

Not part of v1; listed so nothing is lost. No design work is done for these here.

| ID | Task | Notes |
|---|---|---|
| A.1 | Crayon avatar style (placeholder) | Image set per state; uses `AvatarSpec { style: "crayon" }` and the photo-style fallback until all 5 images exist (DESIGN "Styles") |
| A.2 | Chibi avatar style (placeholder) | Same pattern |
| A.3 | Low-poly 3D avatar style (placeholder) | Pre-rendered image set per state |
| A.4 | Find material online (v1.1) | SPEC §1 "v1.1" |
| A.5 | Bring-your-own-key, accounts, Supabase, hosting | See [Moving to Postgres](#moving-to-postgres--supabase-later) |
| A.6 | Desktop / native wrapper | SPEC §6 |
| A.7 | Students see the whiteboard | SPEC "Far out" |

---

## Secrets checklist

| Task | Secret | Where it's used | Confirmed server-side by |
|---|---|---|---|
| T0.6 | OpenRouter, ElevenLabs | `lib/server/env.ts` only | `import "server-only"`; no `NEXT_PUBLIC_` prefix |
| T0.7 | OpenRouter | `/api/dev/ping` (dev only) | `check-no-secrets` postbuild scan |
| T2.2, T2.3 | OpenRouter | concept jobs via `runJob` | route handlers / server actions only |
| T3.7 | OpenRouter | brief job | server only |
| T4.6, T4.9 | OpenRouter | review and judge routes | client sends IDs only |
| T4.11, T5.5 | OpenRouter | Node eval scripts | never bundled; read `.env.local` |
| T5.1, T5.2 | OpenRouter | scoring job | server only |
| T6.4, T6.6 | ElevenLabs | TTS and voices routes | client sends question/voice IDs to our route only |
| T7.3 | OpenRouter | vision job | server only |

Rule for reviewers: any PR that adds `process.env.*` outside `lib/server/env.ts`, or a `fetch` to `openrouter.ai` / `elevenlabs.io` outside `lib/server/`, is rejected.

---

## Risk list and spikes

Do each spike as a throwaway script or page in `scripts/spikes/` before building the task fully. Each takes ≤ half a day.

| # | Risk | Tasks | Cheap spike | Go / no-go signal |
|---|---|---|---|---|
| R1 | **Hand-raise timing and quality**: hands rise too often, too rarely, or late; questions don't sound like the persona; hints leak answers. | T4.6, T4.7, T4.11, T4.13 | Script: load one real PDF's chunks + 4 hand-written brief digests; replay 3 scripted transcripts (clean, 3 planted mistakes, vague) message by message through the A4 prompt on the fast model; print candidates, urges, latency, tokens; check whether prompt caching applies via OpenRouter. | ≥ 2/3 planted mistakes produce a hinting candidate; clean transcript yields candidates on < 50% of messages; p50 latency ≤ 2 s. If latency fails: shrink context or try another fast model before building T4.6. |
| R2 | **Speech pause detection**: Web Speech API stops on its own, finalises late, or splits mid-sentence; pauses feel wrong. | T6.1, T6.2 | Bare page that logs every `result`/`end` event with timestamps while you teach for 3 minutes; replay the log through a 20-line segmenter at 0.8 / 1.2 / 1.8 s thresholds. Try Chrome and Safari. | A threshold exists where natural thinking pauses don't split sentences and stopping triggers a review in < 2 s; auto-restart is reliable for 5 minutes. |
| R3 | **ElevenLabs streaming**: slow first audio, no usable timing data for sync, or the mic transcribes the Student's voice. | T6.4, T6.5 | Route that streams one sentence for one voice; measure time-to-first-byte and time-to-first-sound in the browser; check whether the streaming endpoint returns character alignment (confirm against current ElevenLabs docs); play it while speech recognition is running and see whether it's transcribed. | First sound < 1.5 s; either alignment available or estimated-rate sync looks fine; pausing recognition during playback fully prevents echo. |
| R4 | **Scoring quality**: reports miss planted mistakes, invent mistakes, or scores swing between runs. | T5.1, T5.5 | Hand-write 3 transcripts with planted mistakes, a skipped subtopic, and an unresolved question; run the A6 prompt 3 times each on the strong model; diff the outputs. | Finds the planted items, ≤ 1 false mistake per transcript, overall within ±5 across runs. If unstable: score per metric in separate calls, or lower temperature, before building T5.1. |
| R5 | **Concept extraction and merge stability**: re-runs produce near-duplicates or reword concepts; large material exceeds the context budget. | T2.2, T2.3 | Run A1 twice on the same 20-page PDF and once on a 150-page PDF; then run A2 with a related second PDF; compare titles. | Two runs overlap ≥ 80% in titles; merge adds only genuinely new concepts (≤ 1 near-duplicate) after `merge.ts` dedupe; large PDF handled by per-material fallback. |

---

## Suggested build order and critical path

**Totals:** M0 7 · M1 6 · M2 3 · M3 7 · M4 13 · M5 5 · M6 7 · M7 3 · M8 3 → **54 v1 tasks** (+ 7 After-v1 placeholders).

**Critical path to the M4 "feels like a class" point** (longest dependency chain; 15 tasks):

T0.1 → T0.2 → T0.3 → T1.1 → T1.2 → T1.3 → T1.4 → T2.2 → T3.7 → T4.6 → T4.7 → T4.8 → T4.9 → T4.10 → T4.13

(T2.2 also needs T2.1 and T0.7; T3.7 also needs T3.4; T4.6 also needs T4.3. Those join the path without lengthening it if done alongside.)

**Critical path to v1 done** continues: T4.13 → T6.7 for voice (via T6.1 → T6.2 → T6.3), and T4.12 → T5.1/T5.2 → T5.3 → T8.3, T5.2 → T8.1 → T8.2.

**To reach M4 fast:**

1. Start **T4.2 (reducer)** and **T3.1 (Blob avatar)** right after T0.1/T0.2; they depend on nothing else.
2. Do **R1 spike** during M1, so A4's shape is proven before T4.6.
3. **Defer off-path tasks until after M4:** T1.5 (docx/pptx), T1.6 (viewer; needed by M5), T2.3 (merge), T3.5 (customize), T3.6 (photo avatars). M4 only needs a PDF, an AI concept list, seated presets, and briefs.
4. Within M4, build **T4.4 with mocked events** in parallel with T4.6, then join them at T4.7.

---

## Dependency graph

```mermaid
flowchart LR
  subgraph M0[M0 Setup]
    T0_1[T0.1 Scaffold] --> T0_2[T0.2 Tokens/theme]
    T0_2 --> T0_3[T0.3 App shell]
    T0_2 --> T0_4[T0.4 Stationery]
    T0_1 --> T0_5[T0.5 Drizzle/SQLite]
    T0_1 --> T0_6[T0.6 Env + AI runner 🔐]
    T0_6 --> T0_7[T0.7 Ping + leak check 🔐]
  end

  subgraph M1[M1 Classrooms & material]
    T1_1[T1.1 Classroom CRUD]
    T1_2[T1.2 Classroom page]
    T1_3[T1.3 Upload]
    T1_4[T1.4 PDF/text extract]
    T1_5[T1.5 docx/pptx]
    T1_6[T1.6 Viewer + delete]
  end
  T0_3 --> T1_1
  T0_4 --> T1_1
  T0_5 --> T1_1
  T1_1 --> T1_2 --> T1_3 --> T1_4
  T1_4 --> T1_5
  T1_4 --> T1_6

  subgraph M2[M2 Concepts]
    T2_1[T2.1 Editable list]
    T2_2[T2.2 Extract A1 🔐]
    T2_3[T2.3 Merge A2 🔐]
  end
  T1_2 --> T2_1
  T2_1 --> T2_2
  T1_4 --> T2_2
  T0_7 --> T2_2
  T2_2 --> T2_3

  subgraph M3[M3 Students]
    T3_1[T3.1 Blob avatar]
    T3_2[T3.2 Presets]
    T3_3[T3.3 Harkness table]
    T3_4[T3.4 Seat students]
    T3_5[T3.5 Customize/save]
    T3_6[T3.6 Photo avatar]
    T3_7[T3.7 Briefs A3 🔐]
  end
  T0_2 --> T3_1
  T3_1 --> T3_2
  T0_5 --> T3_2
  T3_1 --> T3_3
  T3_2 --> T3_4
  T3_3 --> T3_4
  T1_2 --> T3_4
  T3_4 --> T3_5 --> T3_6
  T3_4 --> T3_7
  T2_2 --> T3_7

  subgraph M4[M4 Live session, text]
    T4_1[T4.1 Setup]
    T4_2[T4.2 Reducer]
    T4_3[T4.3 Event log]
    T4_4[T4.4 Live screen]
    T4_5[T4.5 Timer + concept bar]
    T4_6[T4.6 Review A4 🔐]
    T4_7[T4.7 Hand policy]
    T4_8[T4.8 Call on + answer]
    T4_9[T4.9 Judge A5 🔐]
    T4_10[T4.10 Follow-ups]
    T4_11[T4.11 Hints + eval]
    T4_12[T4.12 End session]
    T4_13[T4.13 Feel tuning]
  end
  T2_1 --> T4_1
  T3_4 --> T4_1
  T0_4 --> T4_1
  T0_1 --> T4_2
  T4_1 --> T4_3
  T4_2 --> T4_3
  T4_2 --> T4_4
  T3_3 --> T4_4
  T4_4 --> T4_5
  T4_1 --> T4_5
  T3_7 --> T4_6
  T4_3 --> T4_6
  T4_6 --> T4_7
  T4_4 --> T4_7
  T4_7 --> T4_8 --> T4_9 --> T4_10
  T4_6 --> T4_11
  T4_5 --> T4_12
  T4_3 --> T4_12
  T4_10 --> T4_13
  T4_11 --> T4_13
  T4_12 --> T4_13

  subgraph M5[M5 Scoring & report]
    T5_1[T5.1 Score A6 🔐]
    T5_2[T5.2 Run on end]
    T5_3[T5.3 Report page]
    T5_4[T5.4 Source links]
    T5_5[T5.5 Scoring eval]
  end
  T4_3 --> T5_1
  T0_7 --> T5_1
  T5_1 --> T5_2
  T4_12 --> T5_2
  T5_2 --> T5_3
  T5_3 --> T5_4
  T1_6 --> T5_4
  T5_1 --> T5_5

  subgraph M6[M6 Voice]
    T6_1[T6.1 Speech + captions]
    T6_2[T6.2 Pause segmenter]
    T6_3[T6.3 Call by name]
    T6_4[T6.4 ElevenLabs stream 🔐]
    T6_5[T6.5 Typewriter sync]
    T6_6[T6.6 Voice picker 🔐]
    T6_7[T6.7 Hands-free pass]
  end
  T4_4 --> T6_1 --> T6_2
  T6_2 --> T6_3
  T4_8 --> T6_3
  T0_6 --> T6_4
  T4_8 --> T6_4
  T6_4 --> T6_5
  T6_4 --> T6_6
  T3_5 --> T6_6
  T6_3 --> T6_7
  T6_5 --> T6_7
  T4_13 --> T6_7

  subgraph M7[M7 Whiteboard, outline, images]
    T7_1[T7.1 Whiteboard]
    T7_2[T7.2 Outline]
    T7_3[T7.3 Vision A7 🔐]
  end
  T4_4 --> T7_1
  T4_1 --> T7_2
  T1_4 --> T7_2
  T1_3 --> T7_3
  T2_3 --> T7_3

  subgraph M8[M8 Progress]
    T8_1[T8.1 Strength aggregation]
    T8_2[T8.2 Progress view]
    T8_3[T8.3 Session history]
  end
  T5_2 --> T8_1 --> T8_2
  T5_3 --> T8_3
```

---

## Questions for the Teacher

Things the docs don't settle. Each one names the task that's waiting on it and the interim behaviour that task ships with so work isn't blocked. Answers should move into SPEC.md (per OPEN-QUESTIONS.md).

**Live session**

1. ~~**Guided mode: how does the session move to the next concept?** Teacher clicks next, Teacher says so, or Harkness detects the topic is done (A4 already returns `topicEnded`)? *(T4.5; interim: manual next/previous in the top bar)*~~ **Decided:** SPEC §3 "Moving between concepts".
2. ~~**How often should hands go up?** Baseline chance at a plain pause, max hands up at once, max questions per Student per session. *(T4.7; interim: knobs in `tuning.ts`, tuned in T4.13)*~~ **Decided:** SPEC §3 "Class energy".
3. **Does the 45-second hand timer keep running while the Teacher is answering another Student?** *(T4.2; interim: yes, it keeps running)*
4. **What exactly is a "natural break" for follow-ups?** And is there a limit on follow-ups per original question? *(T4.10; interim: next review after the answer with no other hand up; one follow-up per question)*
5. ~~**After timer zero, can hands already up still be called on, and are queued follow-ups still asked?** "No new hands" suggests follow-ups are dropped. *(T4.2, T4.10; interim: existing hands stay callable until they expire; follow-ups dropped and left unresolved)*~~ **Decided:** SPEC §3 "Timer and ending".
6. **How long a silence counts as a pause in speech** (and is it the same when answering a Student)? *(T6.2; interim: decided by spike R2)*
7. **How is the suggested concept count per timer worked out?** *(T4.1; interim: a per-minute constant in `suggestConceptCount.ts`)*
8. ~~**Can the Teacher dismiss a called-on question without answering it** (e.g. "let's come back to that")? *(T4.8; interim: no; the next message is the answer)*~~ **Decided:** SPEC §4 "Parking a question".
9. ~~**What happens to a session that's abandoned** (tab closed mid-session)? Resume, auto-end and score, or discard? *(T4.3; interim: reopening resumes it if not ended)*~~ **Decided:** SPEC §3 "Leaving a session".
10. **Hands-free: should ending (and starting) a session work by voice?** *(T6.7)*

**Scoring and progress**

11. ~~**Score display scale:** 0–100, percentage, letter grade? Same scale for per-question scores? *(T5.3; interim: stored 0–100, shown as a number)*~~ **Decided:** SPEC §5 "Score scale".
12. **Clarity "for a student at that knowledge level":** with mixed levels at the table, which level is the bar? *(T5.1; interim: each question judged at its asker's level; overall clarity at the class's median level)*
13. ~~**Do ignored (expired) hands count against "Resolving confusion"?** And what is the metric when no questions were asked? *(T5.1)*~~ **Decided:** SPEC §5 Resolving confusion.
14. ~~**Concept strength across sessions:** latest session, average, or weighted toward recent sessions? What thresholds map to strong/okay/weak? *(T8.1)*~~ **Decided:** SPEC §5 "Classroom progress".

**Concepts and students**

15. ~~**Preset roster:** the ~6 presets' names, personas, knowledge levels, Blob shapes, Blob colours (the classroom palette is off-limits for Students), and ElevenLabs voice IDs. *(T3.1, T3.2)*~~ **Decided:** SPEC §2 presets.
16. ~~**Default class:** which presets (and how many) are seated for "start a class in one click"? *(T3.4)*~~ **Decided:** SPEC §2 default class.
17. **If the Teacher deleted an AI concept, should a later upload that covers it bring it back?** *(T2.3; interim: no, deleted stays deleted)*
18. **What counts as "classroom changed" for regenerating briefs?** New material? Concept list edits? *(T3.7; interim: Student settings, concept list, and material set all count)*
19. **Saved students vs classroom copies:** when the Teacher edits a saved Student, should classrooms that already use it update? *(T3.5; interim: no, classrooms hold copies)*

**Material, outline, whiteboard, settings**

20. **Outline:** per session or per classroom? Which formats? Display-only, or should Students and scoring use it? *(T7.2; interim: per session, paste or text/PDF, display-only)*
21. **Whiteboard:** saved with the session (and shown in the report) or discarded at the end? *(T7.1; interim: discarded)*
22. **Deleting a classroom:** delete its sessions, reports, and uploaded files too? *(T1.1; interim: yes, cascade with a clear confirm)*
23. **Upload limits:** max file size / page count; which code file extensions; HEIC photos? *(T1.3, T7.3)*
24. **Settings page:** what belongs there in v1 beyond the theme toggle? *(T0.3)*
25. **Vision model:** use the strong tier's model (if it accepts images) or a separate config entry? *(T0.6, T7.3; interim: separate `MODEL_VISION`)*
26. **Browser support:** the Web Speech API works best in Chrome/Edge. Is Chrome-only voice acceptable for v1? *(T6.1)*
