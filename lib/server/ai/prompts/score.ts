import "server-only";
import { z } from "zod";

/* A6 · Score session (strong) */
export const ScoreSessionSchema = z.object({
  accuracy: z.object({
    score: z.number().min(0).max(100),
    mistakes: z.array(
      z.object({
        eventId: z.string().describe("id of the Teacher line that contains the mistake"),
        statement: z.string().describe("The Teacher's wrong statement, quoted or closely paraphrased"),
        whyWrong: z.string().describe("What the material actually says, briefly"),
        chunkIds: z.array(z.string()),
      }),
    ),
  }),
  coverage: z.object({
    touchedConceptIds: z.array(z.string()).describe("Concepts the Teacher actually taught or discussed"),
    subtopics: z.array(
      z.object({
        conceptId: z.string(),
        subtopicId: z.string(),
        explained: z.union([z.literal(0), z.literal(0.5), z.literal(1)]),
      }),
    ),
    gaps: z.array(
      z.object({
        conceptId: z.string(),
        subtopicId: z.string().optional(),
        text: z.string().describe('Starts with "You never explained…" or similar'),
        chunkIds: z.array(z.string()),
      }),
    ),
  }),
  clarity: z.object({ score: z.number().min(0).max(100), notes: z.string() }),
  questions: z.array(
    z.object({
      questionId: z.string(),
      score: z.number().min(0).max(100),
      couldBeClearer: z.string(),
    }),
  ),
  conceptStrength: z.array(
    z.object({
      conceptId: z.string(),
      rating: z.enum(["strong", "okay", "weak"]),
      explainedScore: z.number().min(0).max(100),
      questionsScore: z.number().min(0).max(100).optional(),
      rationale: z.string(),
    }),
  ),
});
export type ScoreSessionOutput = z.infer<typeof ScoreSessionSchema>;

export const SCORE_INSTRUCTIONS = `You grade a study session in a "learn by teaching" app. A human (the Teacher) taught study material out loud to AI students, who asked questions. You measure how well the Teacher UNDERSTOOD and EXPLAINED the material, not presentation polish.

The MATERIAL excerpts are the source of truth.

Grade:
1. accuracy (0–100): did the Teacher say anything that contradicts the material? List each mistake with the event id of the Teacher line, what's wrong, and supporting chunk ids. No mistakes → high score. Don't count simplifications that are still correct.
2. coverage: for every in-scope subtopic (given with ids), rate explained = 1 (clearly explained), 0.5 (partly/mentioned), 0 (not explained). Also list touchedConceptIds (concepts the Teacher actually taught). List gaps: important subtopics never explained, each starting "You never explained…", with chunk ids from the material where it's covered. In OPEN mode only list gaps inside concepts the Teacher touched.
3. clarity (0–100): could students at their knowledge levels follow? Jargon without explanation, rambling, or skipped steps lower it. Judge each answer against the level of the student who asked.
4. questions: score every question that was asked AND answered (0–100) on whether the answer actually resolved the student's confusion and was correct; say briefly what could have been clearer. Unanswered questions get score 0 with a note.
5. conceptStrength: for each in-scope concept the Teacher touched (Guided: every chosen concept), rate strong / okay / weak from how well it was explained and how well questions about it were answered.

Be specific and fair. Quote or closely paraphrase the Teacher.`;

export function scorePrompt(i: {
  mode: "guided" | "open";
  concepts: { id: string; title: string; subtopics: { id: string; title: string }[] }[];
  transcript: { eventId: string; clock: string; speaker: string; text: string }[];
  questions: { id: string; studentName: string; knowledgeLevel: number; text: string; answer?: string; status: string; liveResolved?: boolean | null }[];
  excerpts: { id: string; text: string }[];
  students: { name: string; knowledgeLevel: number }[];
}): string {
  const concepts = i.concepts
    .map(
      (c) =>
        `<concept id="${c.id}" title="${c.title}">\n${(c.subtopics.length ? c.subtopics : [{ id: c.id, title: "(the concept as a whole)" }])
          .map((s) => `  <subtopic id="${s.id}">${s.title}</subtopic>`)
          .join("\n")}\n</concept>`,
    )
    .join("\n");
  return `Mode: ${i.mode === "guided" ? "GUIDED (coverage is scored against these chosen concepts)" : "OPEN (coverage only counts concepts the Teacher touched)"}

Students: ${i.students.map((s) => `${s.name} (level ${s.knowledgeLevel}/100)`).join(", ")}

In-scope concepts:
${concepts}

Material excerpts:
${i.excerpts.map((e) => `<chunk id="${e.id}">\n${e.text}\n</chunk>`).join("\n") || "(none)"}

Transcript:
${i.transcript.map((t) => `[${t.eventId}] ${t.clock} ${t.speaker}: ${t.text}`).join("\n") || "(the Teacher said nothing)"}

Questions:
${
  i.questions
    .map(
      (q) =>
        `<question id="${q.id}" student="${q.studentName}" level="${q.knowledgeLevel}" status="${q.status}"${q.liveResolved != null ? ` liveResolved="${q.liveResolved}"` : ""}>\nQ: ${q.text}\nA: ${q.answer ?? "(not answered)"}\n</question>`,
    )
    .join("\n") || "(none)"
}`;
}
