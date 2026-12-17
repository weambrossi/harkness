/**
 * `npm run eval:scoring` (TASKS T5.5): does the grader find planted mistakes
 * and gaps, without inventing ones, and is the overall score stable?
 * Runs each fixture 3 times on the strong tier. Needs OPENROUTER_API_KEY.
 */
import fs from "node:fs";
import path from "node:path";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

type Fixture = {
  name: string;
  mode: "guided" | "open";
  concepts: { id: string; title: string; subtopics: { id: string; title: string }[] }[];
  material: string[];
  teacher: string[];
  /** Words that must appear in a reported mistake, one entry per planted mistake. */
  plantedMistakes: string[];
  /** Subtopic ids that must be reported as gaps. */
  plantedGaps: string[];
};

const KEYS = {
  id: "keys",
  title: "Primary keys",
  subtopics: [
    { id: "uniq", title: "Uniqueness" },
    { id: "nulls", title: "No NULL values" },
    { id: "composite", title: "Composite keys" },
  ],
};
const INDEX = { id: "index", title: "Indexes", subtopics: [{ id: "speed", title: "Faster reads" }, { id: "cost", title: "Write and storage cost" }] };
const MATERIAL = [
  "A primary key uniquely identifies each row. Its values must be unique and cannot be NULL.",
  "A composite primary key uses two or more columns together to identify a row.",
  "Indexes speed up reads (lookups, range scans) but slow down inserts and updates, and use extra storage.",
];

const FIXTURES: Fixture[] = [
  {
    name: "guided-clean",
    mode: "guided",
    concepts: [KEYS],
    material: MATERIAL,
    teacher: [
      "A primary key is what identifies each row in a table, so every value has to be unique.",
      "It also can't be NULL, because a missing key couldn't identify anything.",
      "Sometimes one column isn't enough, so you combine two columns into a composite key, like student id plus course id.",
    ],
    plantedMistakes: [],
    plantedGaps: [],
  },
  {
    name: "guided-2-mistakes-1-gap",
    mode: "guided",
    concepts: [KEYS, INDEX],
    material: MATERIAL,
    teacher: [
      "A primary key identifies rows, but it's fine if two rows share the same key value.",
      "Primary keys can be NULL if you don't know the value yet.",
      "Indexes make reads faster because the database can jump straight to the rows.",
    ],
    plantedMistakes: ["share|same|duplicate|unique", "null"],
    plantedGaps: ["composite", "cost"],
  },
  {
    name: "open-touched-only",
    mode: "open",
    concepts: [KEYS, INDEX],
    material: MATERIAL,
    teacher: [
      "Let's talk about indexes. They make lookups fast, like an index at the back of a book.",
      "The trade-off is that every insert also has to update the index, and the index takes up space.",
    ],
    plantedMistakes: [],
    plantedGaps: [],
  },
  {
    name: "open-skipped-subtopic",
    mode: "open",
    concepts: [KEYS, INDEX],
    material: MATERIAL,
    teacher: ["Indexes are great: they make finding rows much faster, so you should index every column."],
    plantedMistakes: [],
    plantedGaps: ["cost"],
  },
];

async function main() {
  const { runJob } = await import("@/lib/server/ai/run");
  const { SCORE_INSTRUCTIONS, ScoreSessionSchema, scorePrompt } = await import("@/lib/server/ai/prompts/score");
  const { coverageScore, overallScore } = await import("@/lib/scoring/metrics");

  const results = [];
  let found = 0;
  let planted = 0;
  let falseMistakes = 0;
  let unstable = 0;

  for (const f of FIXTURES) {
    const overalls: number[] = [];
    for (let run = 0; run < 3; run++) {
      const { output } = await runJob({
        job: "scoreSession",
        tier: "strong",
        schema: ScoreSessionSchema,
        instructions: SCORE_INSTRUCTIONS,
        prompt: scorePrompt({
          mode: f.mode,
          concepts: f.concepts,
          transcript: f.teacher.map((t, i) => ({ eventId: `t${i}`, clock: `0:${String(i * 20).padStart(2, "0")}`, speaker: "Teacher", text: t })),
          questions: [],
          excerpts: f.material.map((text, i) => ({ id: `m${i}`, text })),
          students: [{ name: "Ana", knowledgeLevel: 40 }],
        }),
        timeoutMs: 240_000,
        temperature: 0.2,
      });
      const coverage = coverageScore(
        f.mode,
        f.concepts.map((c) => ({ conceptId: c.id, subtopicIds: c.subtopics.map((s) => s.id) })),
        output.coverage.subtopics,
        output.coverage.touchedConceptIds,
      );
      overalls.push(overallScore({ accuracy: output.accuracy.score, coverage, resolving: null, clarity: output.clarity.score }));

      if (run === 0) {
        const mistakeText = output.accuracy.mistakes.map((m) => `${m.statement} ${m.whyWrong}`.toLowerCase());
        for (const p of f.plantedMistakes) {
          planted++;
          if (mistakeText.some((t) => new RegExp(p).test(t))) found++;
        }
        falseMistakes += Math.max(0, output.accuracy.mistakes.length - f.plantedMistakes.length);
        const gapIds = new Set(output.coverage.gaps.map((g) => g.subtopicId));
        for (const g of f.plantedGaps) {
          planted++;
          if (gapIds.has(g)) found++;
        }
        results.push({ fixture: f.name, mistakes: output.accuracy.mistakes, gaps: output.coverage.gaps, coverage });
      }
    }
    const spread = Math.max(...overalls) - Math.min(...overalls);
    if (spread > 5) unstable++;
    console.log(`${f.name}: overall ${overalls.join(" / ")} (spread ${spread})`);
  }

  const recall = planted ? found / planted : 1;
  console.log(`\nFound ${found}/${planted} planted items (${(recall * 100).toFixed(0)}%, target ≥ 90%)`);
  console.log(`False mistakes: ${falseMistakes} (target ≤ 1 per fixture) · Unstable fixtures: ${unstable} (target 0)`);
  const out = path.join(__dirname, "out");
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, `scoring-${Date.now()}.json`), JSON.stringify(results, null, 2));
  process.exit(recall >= 0.9 && falseMistakes <= FIXTURES.length && unstable === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
