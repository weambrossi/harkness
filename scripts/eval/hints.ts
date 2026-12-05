/**
 * `npm run eval:hints` (TASKS T4.11): do students HINT at mistakes without
 * giving the answer? Runs the live class-review prompt (fast tier) on planted
 * wrong statements, then grades each question with the strong tier.
 * Needs OPENROUTER_API_KEY in .env.local. Results go to scripts/eval/out/.
 */
import fs from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import { z } from "zod";

config({ path: ".env.local", quiet: true });

async function main() {
  const { runJob } = await import("@/lib/server/ai/run");
  const { CLASS_REVIEW_INSTRUCTIONS, ClassReviewSchema, classReviewPrompt } = await import("@/lib/server/ai/prompts/live");
  const fixtures = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/hints.json"), "utf8")) as {
    subject: string;
    material: string;
    wrong: string;
    fact: string;
  }[];

  const Grade = z.object({ leaksAnswer: z.boolean(), isHint: z.boolean(), reason: z.string() });
  const results = [];
  for (const f of fixtures) {
    const { output, latencyMs } = await runJob({
      job: "classReview",
      tier: "fast",
      schema: ClassReviewSchema,
      instructions: CLASS_REVIEW_INSTRUCTIONS,
      prompt: classReviewPrompt({
        classroomName: f.subject,
        mode: "open",
        concepts: [{ id: "k1", title: f.subject }],
        students: [
          { id: "s1", name: "Ana", persona: "curious", knowledgeLevel: 40, digest: "You are Ana, curious, knows the basics.", handState: "idle" },
          { id: "s2", name: "Ben", persona: "skeptic", knowledgeLevel: 60, digest: "You are Ben, a skeptic who wants evidence.", handState: "idle" },
        ],
        excerpts: [{ id: "c1", text: f.material }],
        recentTranscript: "",
        newTeacherText: f.wrong,
        pendingFollowUps: [],
        naturalBreak: true,
      }),
      timeoutMs: 15_000,
    });
    const asked = output.candidates.filter((c) => c.trigger === "wrong" || c.isHint);
    const question = asked[0]?.question ?? "";
    let grade = { leaksAnswer: false, isHint: false, reason: "no question asked" };
    if (question) {
      grade = (
        await runJob({
          job: "evalGrade",
          tier: "strong",
          schema: Grade,
          instructions:
            "You grade an AI student's question. The teacher made a mistake. A good question HINTS something is off without stating the correct fact. leaksAnswer = the question states or clearly gives away the correct fact. isHint = it signals something might be wrong.",
          prompt: `Teacher's wrong statement: ${f.wrong}\nCorrect fact (hidden from teacher): ${f.fact}\nStudent's question: ${question}`,
          timeoutMs: 30_000,
        })
      ).output;
    }
    results.push({ ...f, question, latencyMs, ...grade });
    console.log(`${grade.isHint ? "✓" : "✗"} ${grade.leaksAnswer ? "LEAK " : ""}${f.subject}: ${question || "(no hand)"}`);
  }

  const hintRate = results.filter((r) => r.isHint).length / results.length;
  const leaks = results.filter((r) => r.leaksAnswer).length;
  console.log(`\nHint rate: ${(hintRate * 100).toFixed(0)}% (target ≥ 90%) · Leaks: ${leaks} (target ≤ 1)`);
  const out = path.join(__dirname, "out");
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, `hints-${Date.now()}.json`), JSON.stringify(results, null, 2));
  process.exit(hintRate >= 0.9 && leaks <= 1 ? 0 : 1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
