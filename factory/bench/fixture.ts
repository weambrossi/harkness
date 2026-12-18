import fs from "node:fs";
import path from "node:path";
import { commit, git } from "../src/git.ts";
import type { Plan, Scenario, ScenarioSet, Spec, Step, Task } from "../src/schema.ts";

/** A small existing product. `total <category>` has a planted bug: it matches by prefix. */
export const LEDGER: Record<string, string> = {
  "README.md": "# Ledger\n\nRecords spending.\n\n- `node src/cli.ts add <cents> <category>` prints `Added <cents> <category>`\n- `node src/cli.ts list` prints one `<cents> <category>` line per entry, oldest first\n- `node src/cli.ts total [category]` prints the sum in cents, for one category if given\n\nBad input prints a message to stderr and exits 2. Data is in `DATA_DIR/ledger.json` (default `./data`).\n",
  ".gitignore": "data/\nnode_modules/\n",
  "package.json": JSON.stringify({ name: "ledger", version: "1.0.0", type: "module", private: true, scripts: { test: "node --test" } }, null, 2) + "\n",
  "factory.config.json": JSON.stringify({
    setup: null, checks: { test: "node --test" }, cli: "node src/cli.ts", server: null,
    architecture: [{ name: "core is pure", from: "src/core/**", disallow: ["src/cli.ts", "src/store.ts", "node:*"], why: "Core logic must not do I/O." }],
    limits: { concurrency: 2 },
  }, null, 2) + "\n",
  "src/core/ledger.ts": `export interface Entry { cents: number; category: string }

export function parseEntry(cents: string | undefined, category: string | undefined): Entry {
  const n = Number(cents);
  if (!Number.isInteger(n) || n <= 0) throw new RangeError("The amount must be a whole number of cents above 0.");
  if (!category?.trim()) throw new RangeError("A category is required.");
  return { cents: n, category: category.trim() };
}

export function total(entries: Entry[], category?: string): number {
  return entries.filter((e) => !category || e.category.startsWith(category)).reduce((sum, e) => sum + e.cents, 0);
}
`,
  "src/store.ts": `import fs from "node:fs";
import path from "node:path";
import type { Entry } from "./core/ledger.ts";

const dir = process.env.DATA_DIR ?? "data";
const file = path.join(dir, "ledger.json");

export function load(): Entry[] {
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Entry[]) : [];
}
export function save(entries: Entry[]): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(entries));
}
`,
  "src/cli.ts": `import { parseEntry, total } from "./core/ledger.ts";
import { load, save } from "./store.ts";

const [command, ...args] = process.argv.slice(2);
try {
  if (command === "add") {
    const entry = parseEntry(args[0], args[1]);
    save([...load(), entry]);
    console.log(\`Added \${entry.cents} \${entry.category}\`);
  } else if (command === "list") {
    for (const e of load()) console.log(\`\${e.cents} \${e.category}\`);
  } else if (command === "total") {
    console.log(String(total(load(), args[0])));
  } else {
    throw new RangeError("Use add, list or total.");
  }
} catch (error) {
  if (!(error instanceof RangeError)) throw error;
  console.error(error.message);
  process.exitCode = 2;
}
`,
  "test/ledger.test.ts": `import assert from "node:assert/strict";
import test from "node:test";
import { parseEntry, total } from "../src/core/ledger.ts";

test("adds up every entry", () => {
  assert.equal(total([{ cents: 500, category: "food" }, { cents: 250, category: "bus" }]), 750);
});
test("rejects an amount that is not a positive whole number", () => {
  assert.throws(() => parseEntry("-5", "food"), RangeError);
  assert.throws(() => parseEntry("1.5", "food"), RangeError);
});
`,
};

export function write(dir: string, files: Record<string, string>): void {
  for (const [f, content] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), content); }
}
export function replace(dir: string, file: string, from: string, to: string): void {
  const p = path.join(dir, file), text = fs.readFileSync(p, "utf8");
  if (!text.includes(from)) throw new Error(`Fixture text not found in ${file}: ${from}`);
  fs.writeFileSync(p, text.replace(from, to));
}
export function product(dir: string, files: Record<string, string>): string {
  fs.mkdirSync(dir, { recursive: true });
  const real = fs.realpathSync(dir);
  git(real, "init", "-q", "-b", "main");
  git(real, "config", "user.email", "bench@localhost"); git(real, "config", "user.name", "Bench");
  write(real, files);
  if (Object.keys(files).length) commit(real, "Start"); else git(real, "commit", "-q", "--allow-empty", "-m", "Start");
  return real;
}

// ---- Short builders for scripted agents ----

export function spec(kind: Spec["kind"], criteria: string[], over: Partial<Spec> = {}): Spec {
  return {
    title: "Benchmark change", kind, problem: "Benchmark.", users: ["Tester"], stories: [],
    requirements: [{ id: "R1", type: "functional", text: "The requested behaviour holds.", criteria: criteria.map((text, i) => ({ id: `R1.${i + 1}`, text })) }],
    constraints: [], nonGoals: [], edgeCases: [], failureScenarios: [], publicInterface: "The ledger CLI as documented in the README.", surface: "cli",
    assumptions: [], conflicts: [], blockingQuestions: [], definitionOfDone: ["Every criterion holds."], ...over,
  };
}
export const run = (args: string[], stdout: string[] = [], o: Partial<Extract<Step, { type: "run" }>> = {}): Step => ({ type: "run", args, stdin: null, exit: 0, stdoutIncludes: stdout, stdoutExcludes: [], stdoutMatches: [], stderrIncludes: [], json: [], ...o });
export const scenario = (n: number, kind: Scenario["kind"], steps: Step[], criteria = ["R1.1"]): Scenario => ({ id: `S${n}`, title: `Scenario ${n}`, criteria, kind, steps });
export const scenarios = (...list: Scenario[]): ScenarioSet => ({ scenarios: list, uncovered: [] });
export const task = (id: string, files: string[], over: Partial<Task> = {}): Task => ({ id, title: `Task ${id}`, description: "Make the benchmark change as specified.", requirements: ["R1"], dependsOn: [], files, doneWhen: ["It works."], ...over });
export const plan = (tasks: Task[], over: Partial<Plan> = {}): Plan => ({ summary: "Benchmark.", design: "Smallest change.", decisions: [], project: null, newDependencies: [], tasks, ...over });
export const done = { status: "done", summary: "Done.", blockedReason: null, blockedKind: null } as const;
export const cleanReview = { summary: "Nothing to report.", findings: [] };
