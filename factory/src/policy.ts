import fs from "node:fs";
import path from "node:path";
import { GATES } from "./gates.ts";
import { factoryRoot, sha256, walk } from "./util.ts";

const LOCK = path.join(factoryRoot, "bench", "policy.lock.json");
const RESULTS = path.join(factoryRoot, "bench", "results", "scripted.json");
interface Lock { version: string; gates: string[]; benchmarks: string[] }

/** One hash over everything that can change how work is judged: code, prompts and benchmark cases. */
export function factoryVersion(): string {
  const files = [...walk(path.join(factoryRoot, "src")), ...walk(path.join(factoryRoot, "prompts")), ...walk(path.join(factoryRoot, "bench")).filter((f) => f.endsWith(".ts"))].sort();
  return sha256(files.map((f) => `${path.relative(factoryRoot, f)}\n${sha256(fs.readFileSync(f, "utf8"))}`).join("\n")).slice(0, 12);
}

/**
 * A change to the factory is accepted only with a passing benchmark run of that
 * exact version, and never with fewer gates or benchmarks than before.
 */
export function policyCommand(accept: boolean, say: (s: string) => void): number {
  const version = factoryVersion();
  const lock = fs.existsSync(LOCK) ? (JSON.parse(fs.readFileSync(LOCK, "utf8")) as Lock) : null;
  const bench = fs.existsSync(RESULTS) ? (JSON.parse(fs.readFileSync(RESULTS, "utf8")) as { version: string; results: { id: string; ok: boolean }[] }) : null;
  const problems: string[] = [];
  for (const g of lock?.gates ?? []) if (!(GATES as readonly string[]).includes(g)) problems.push(`The "${g}" gate was removed.`);
  const ran = new Set(bench?.results.map((r) => r.id));
  for (const b of lock?.benchmarks ?? []) if (!ran.has(b)) problems.push(`Benchmark ${b} is missing from the latest results.`);
  if (bench?.version !== version) problems.push(`The benchmark results are for ${bench?.version ?? "nothing"}, not the current ${version}. Run \`factory bench\`.`);
  for (const r of bench?.results ?? []) if (!r.ok) problems.push(`Benchmark ${r.id} fails.`);
  if (!accept && lock?.version !== version) problems.push(`This version (${version}) has not been accepted. Run \`factory policy --accept\` and commit the lock file for review.`);
  if (problems.length) { problems.forEach(say); return 1; }
  if (accept) fs.writeFileSync(LOCK, `${JSON.stringify({ version, gates: [...GATES], benchmarks: [...ran] } satisfies Lock, null, 2)}\n`);
  say(`${accept ? "Accepted" : "OK"}: ${version}, ${GATES.length} gates, ${ran.size} benchmarks passing.`);
  return 0;
}
