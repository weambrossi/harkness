/**
 * `npm run cost`: token use and latency per AI job from data/ai-calls.jsonl
 * (TASKS T4.13). Multiply tokens by current OpenRouter prices for cost.
 * Pass a number to look at only the last N calls: `npm run cost -- 200`.
 */
import fs from "node:fs";
import path from "node:path";

const file = path.join(process.cwd(), "data", "ai-calls.jsonl");
if (!fs.existsSync(file)) {
  console.log("No AI calls logged yet (data/ai-calls.jsonl).");
  process.exit(0);
}
const limit = Number(process.argv[2]) || Infinity;
const lines = fs.readFileSync(file, "utf8").trim().split("\n").slice(-limit);
type Row = { job: string; model: string; latencyMs: number; inputTokens?: number; outputTokens?: number; ok: boolean };
const rows = lines.map((l) => JSON.parse(l) as Row);

const byJob = new Map<string, Row[]>();
for (const r of rows) byJob.set(`${r.job} (${r.model})`, [...(byJob.get(`${r.job} (${r.model})`) ?? []), r]);

const pct = (xs: number[], p: number) => xs.sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))] ?? 0;
console.log("job (model)".padEnd(56), "calls  fail  p50ms  p95ms   in tok   out tok");
for (const [job, rs] of byJob) {
  const lat = rs.filter((r) => r.ok).map((r) => r.latencyMs);
  console.log(
    job.padEnd(56),
    String(rs.length).padStart(5),
    String(rs.filter((r) => !r.ok).length).padStart(5),
    String(pct(lat, 0.5)).padStart(6),
    String(pct(lat, 0.95)).padStart(6),
    String(rs.reduce((n, r) => n + (r.inputTokens ?? 0), 0)).padStart(8),
    String(rs.reduce((n, r) => n + (r.outputTokens ?? 0), 0)).padStart(9),
  );
}
