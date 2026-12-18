import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { factoryRoot } from "../src/util.ts";

/** Breaks one safeguard at a time in a copy of the factory. The named benchmark must then fail. */
const MUTANTS: { name: string; file: string; from: string; to: string; caughtBy: string }[] = [
  { name: "gates approve everything", file: "src/engine.ts", from: "if (violations.length) {", to: "if (false) {", caughtBy: "B07" },
  { name: "failed acceptance is ignored", file: "src/engine.ts", from: 'if (!failedChecks.length && !failed.length) return "review";', to: 'return "review";', caughtBy: "B08" },
  { name: "new tests need not fail on old code", file: "src/engine.ts", from: 'return r.status === "failed" ?', to: "return true ?", caughtBy: "B03" },
  { name: "a missing regression test is fine", file: "src/engine.ts", from: 'if (!tests.length) return { name: "red", status: "failed"', to: 'if (!tests.length) return { name: "red", status: "passed"', caughtBy: "B03" },
  { name: "merged code is not re-checked", file: "src/engine.ts", from: "if (before !== base) {", to: "if (false) {", caughtBy: "B09" },
  { name: "an interruption costs an attempt", file: "src/engine.ts", from: "Math.max(0, t.attempts - 1)", to: "t.attempts", caughtBy: "B06" },
  { name: "dependencies need no approval", file: "src/engine.ts", from: 'config.approvals.dependencies === "manual" && run.auto', to: "false", caughtBy: "B10" },
  { name: "a judge can drop a scenario", file: "src/engine.ts", from: '.filter((a) => a.status === "pending");\n    if (pending.length)', to: '.filter(() => false);\n    if (pending.length)', caughtBy: "B12" },
  { name: "questions do not stop the run", file: "src/engine.ts", from: "if (spec.blockingQuestions.length) {", to: "if (false) {", caughtBy: "B05" },
  { name: "the builder sees hidden expectations", file: "src/scenarios.ts", from: '${e.observed}`, e.observed)', to: '${e.observed}`, `${e.message} ${e.observed}`)', caughtBy: "B08" },
  { name: "earlier releases are not re-checked", file: "src/engine.ts", from: 'if (other.status !== "released" || other.id === id) continue;', to: "continue;", caughtBy: "B02" },
  { name: "a usage limit counts as a failure", file: "src/agents.ts", from: 'return "resource_exhaustion";', to: 'return "infrastructure";', caughtBy: "B13" },
  { name: "remaining objections are waved through", file: "src/engine.ts", from: 'if (a.status === "approved") return "package";', to: 'store.decide(a.id, "approved", "nobody"); return "package";', caughtBy: "B14" },
];

const modules = path.resolve(path.dirname(createRequire(import.meta.url).resolve("zod/package.json")), "..");
let missed = 0;
for (const m of MUTANTS) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "mutant-")), dir = path.join(root, "factory");
  try {
    for (const d of ["src", "prompts", "bench", "bin", "package.json"]) fs.cpSync(path.join(factoryRoot, d), path.join(dir, d), { recursive: true, filter: (f) => !f.includes("results") });
    fs.symlinkSync(modules, path.join(root, "node_modules"));
    const file = path.join(dir, m.file), text = fs.readFileSync(file, "utf8");
    if (!text.includes(m.from)) throw new Error(`"${m.name}" no longer applies; update bench/mutants.ts.`);
    fs.writeFileSync(file, text.replace(m.from, m.to));
    const r = spawnSync(path.join(dir, "bin/factory"), ["bench", m.caughtBy], { encoding: "utf8", timeout: 240_000, env: { ...process.env, FACTORY_HOME: path.join(root, "home"), TMPDIR: root } });
    const caught = r.status === 1 && r.stdout.includes("FAIL ");
    if (!caught) missed++;
    console.log(`${caught ? "caught" : "MISSED"}  ${m.name} (${m.caughtBy})${caught ? "" : `\n${r.stdout}\n${r.stderr}`}`);
  } finally { fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}
console.log(`${MUTANTS.length - missed}/${MUTANTS.length} broken safeguards were caught.`);
process.exitCode = missed ? 1 : 0;
