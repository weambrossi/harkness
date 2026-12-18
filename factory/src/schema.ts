import { z } from "zod";

// Agent outputs use `.nullable()` rather than `.optional()`: OpenAI's strict
// structured output requires every property to be listed as required.

const Id = (re: RegExp) => z.string().regex(re);

export const Criterion = z.object({ id: Id(/^R\d+\.\d+$/), text: z.string().min(8) });
export const Requirement = z.object({
  id: Id(/^R\d+$/),
  type: z.enum(["functional", "business_rule", "security", "performance", "accessibility", "reliability", "other"]),
  text: z.string().min(8),
  criteria: z.array(Criterion).min(1),
});
export const Spec = z.object({
  title: z.string(),
  kind: z.enum(["new_app", "feature", "bug", "refactor"]),
  problem: z.string(),
  users: z.array(z.string()),
  stories: z.array(z.string()),
  requirements: z.array(Requirement).min(1),
  constraints: z.array(z.string()),
  nonGoals: z.array(z.string()),
  edgeCases: z.array(z.string()),
  failureScenarios: z.array(z.string()),
  publicInterface: z.string().min(20),
  surface: z.enum(["cli", "http", "browser", "mixed"]),
  assumptions: z.array(z.string()),
  conflicts: z.array(z.string()),
  blockingQuestions: z.array(z.object({ question: z.string(), options: z.array(z.string()), whyItMatters: z.string() })),
  definitionOfDone: z.array(z.string()),
});
export type Spec = z.infer<typeof Spec>;

const JsonAssert = z.object({
  path: z.string().describe("Dot path such as items.0.name, or an empty string for the whole body"),
  op: z.enum(["equals", "exists", "absent", "length", "matches"]),
  valueJson: z.string().nullable().describe("JSON-encoded expected value; null for exists/absent"),
});
const RunStep = z.object({
  type: z.literal("run"),
  args: z.array(z.string()),
  stdin: z.string().nullable(),
  exit: z.number().int().nullable().describe("Exact exit code; null to only require a nonzero code"),
  stdoutIncludes: z.array(z.string()),
  stdoutExcludes: z.array(z.string()),
  stdoutMatches: z.array(z.string()),
  stderrIncludes: z.array(z.string()),
  json: z.array(JsonAssert),
});
const WriteStep = z.object({ type: z.literal("writeFile"), where: z.enum(["cwd", "data"]).describe("data is the product's DATA_DIR"), path: z.string(), content: z.string() });
const ReadStep = z.object({ type: z.literal("readFile"), where: z.enum(["cwd", "data"]), path: z.string(), includes: z.array(z.string()), excludes: z.array(z.string()) });
const HttpStep = z.object({
  type: z.literal("http"),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  path: z.string(),
  headers: z.array(z.object({ name: z.string(), value: z.string() })),
  body: z.string().nullable(),
  status: z.number().int(),
  responseHeaders: z.array(z.object({ name: z.string(), includes: z.string() })),
  bodyIncludes: z.array(z.string()),
  bodyExcludes: z.array(z.string()),
  json: z.array(JsonAssert),
  capture: z.array(z.object({ name: z.string(), path: z.string() })).describe("Saved values, used later as {{name}}"),
});
const RestartStep = z.object({ type: z.literal("restart") });
const StartFailsStep = z.object({ type: z.literal("startFails"), exit: z.number().int().nullable().describe("Exact exit code; null for any nonzero code"), stderrIncludes: z.array(z.string()) });
const BrowserStep = z.object({
  type: z.literal("browser"),
  action: z.enum(["goto", "fill", "select", "click", "press", "reload", "expectText", "expectNoText", "expectValue", "expectRole", "expectNoRole", "a11y"]),
  target: z.string().nullable().describe("URL path for goto; accessible name (label, button text) for fill, select, click, expectValue, expectRole"),
  value: z.string().nullable().describe("Text for fill, select, press, expectText, expectNoText, expectValue; the ARIA role for expectRole, such as heading, button, checkbox, alert"),
});
export const Step = z.union([RunStep, WriteStep, ReadStep, HttpStep, RestartStep, StartFailsStep, BrowserStep]);
export type Step = z.infer<typeof Step>;
export const Scenario = z.object({
  id: Id(/^S\d+$/),
  title: z.string(),
  criteria: z.array(Id(/^R\d+\.\d+$/)).min(1),
  kind: z.enum(["happy", "negative", "boundary", "regression"]),
  steps: z.array(Step).min(1),
});
export type Scenario = z.infer<typeof Scenario>;
export const ScenarioSet = z.object({ scenarios: z.array(Scenario).min(1), uncovered: z.array(z.object({ criterion: z.string(), reason: z.string() })) });
export type ScenarioSet = z.infer<typeof ScenarioSet>;

export const Checks = z.object({
  format: z.string().nullish(),
  lint: z.string().nullish(),
  typecheck: z.string().nullish(),
  test: z.string(),
  build: z.string().nullish(),
});
export const ArchRule = z.object({ name: z.string(), from: z.string(), disallow: z.array(z.string()), why: z.string() });

export const Project = z.object({
  setup: z.string().nullable(),
  checks: z.object({
    format: z.string().nullable(), lint: z.string().nullable(), typecheck: z.string().nullable(), test: z.string(), build: z.string().nullable(),
  }),
  cli: z.string().nullable().describe("Command prefix that runs the CLI from the repo root, e.g. node src/cli.ts"),
  server: z.object({ prepare: z.string().nullable(), command: z.string(), readyPath: z.string() }).nullable(),
  architecture: z.array(ArchRule),
});
export const Task = z.object({
  id: Id(/^T\d+$/),
  title: z.string(),
  description: z.string().min(20),
  requirements: z.array(Id(/^R\d+$/)).min(1),
  dependsOn: z.array(Id(/^T\d+$/)),
  files: z.array(z.string()).min(1).describe("Globs this task may create or change, including its tests"),
  doneWhen: z.array(z.string()).min(1),
});
export type Task = z.infer<typeof Task>;
export const Plan = z.object({
  summary: z.string(),
  design: z.string(),
  decisions: z.array(z.object({ decision: z.string(), why: z.string(), alternatives: z.string() })),
  project: Project.nullable().describe("Required for a new app; null when factory.config.json already exists"),
  newDependencies: z.array(z.object({ name: z.string(), why: z.string() })),
  tasks: z.array(Task).min(1),
});
export type Plan = z.infer<typeof Plan>;

export const WorkResult = z.object({
  status: z.enum(["done", "blocked"]),
  summary: z.string(),
  blockedReason: z.string().nullable(),
  blockedKind: z.enum(["spec_ambiguity", "incorrect_assumption", "needs_permission", "environment"]).nullable(),
});
export type WorkResult = z.infer<typeof WorkResult>;

export const Review = z.object({
  summary: z.string(),
  findings: z.array(z.object({
    severity: z.enum(["blocker", "major", "minor"]),
    area: z.enum(["correctness", "security", "maintainability", "tests", "requirements"]),
    file: z.string(),
    line: z.number().int().nullable(),
    claim: z.string(),
    failureScenario: z.string(),
    status: z.enum(["new", "still_present", "caused_by_fix"]),
  })),
});
export type Review = z.infer<typeof Review>;

export const Adjudication = z.object({
  verdicts: z.array(z.object({ scenario: z.string(), verdict: z.enum(["product_defect", "scenario_defect", "spec_ambiguity"]), reason: z.string() })),
});
export const Improvement = z.object({
  proposals: z.array(z.object({
    pattern: z.string(), rootCause: z.string(), whyMissed: z.string(), prevention: z.string(),
    destination: z.enum(["test", "gate", "docs", "architecture", "environment", "prompt"]), evidence: z.array(z.string()),
  })),
});

const Approval = z.enum(["auto", "manual"]);
/** factory.config.json, at the product's root. Agents can never edit it. */
export const Config = z.object({
  setup: z.string().nullish(),
  checks: Checks,
  cli: z.string().nullish(),
  server: z.object({ prepare: z.string().nullish(), command: z.string(), readyPath: z.string().default("/"), readyTimeoutSec: z.number().default(60), exclusive: z.boolean().default(false).describe("Run scenarios one at a time, for apps that keep state at a fixed path") }).nullish(),
  architecture: z.array(ArchRule).default([]),
  protected: z.array(z.string()).default([]),
  deploy: z.object({ command: z.string(), smoke: z.string(), rollback: z.string() }).nullish(),
  approvals: z.object({ dependencies: Approval.default("manual") }).prefault({}),
  limits: z.object({
    concurrency: z.number().int().min(1).max(6).default(2),
    attemptsPerTask: z.number().int().min(1).max(6).default(3),
    remediations: z.number().int().min(0).max(6).default(3),
    agentCalls: z.number().int().min(1).max(200).default(40),
    costUsd: z.number().positive().default(25),
    agentTimeoutMin: z.number().positive().default(25),
    checkTimeoutMin: z.number().positive().default(10),
  }).prefault({}),
});
export type Config = z.infer<typeof Config>;
export type CheckName = keyof Config["checks"];

/** What the agent-facing JSON Schema looks like. */
export function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const s = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  delete s.$schema;
  return s;
}

// ---- Deterministic validation beyond shape ----

export function validateSpec(spec: Spec): string[] {
  const errors: string[] = [];
  const ids = spec.requirements.map((r) => r.id);
  if (new Set(ids).size !== ids.length) errors.push("Requirement ids must be unique.");
  const cids = spec.requirements.flatMap((r) => r.criteria.map((c) => c.id));
  if (new Set(cids).size !== cids.length) errors.push("Criterion ids must be unique.");
  for (const r of spec.requirements) {
    for (const c of r.criteria) {
      if (!c.id.startsWith(`${r.id}.`)) errors.push(`${c.id} must belong to ${r.id}.`);
      const vague = /\b(fast|user-friendly|intuitive|robust|seamless|as appropriate|etc\.?|and so on|TBD)\b/i.exec(c.text);
      if (vague) errors.push(`${c.id} uses "${vague[0]}", which cannot be checked. State an observable result.`);
    }
  }
  if (spec.conflicts.length && !spec.blockingQuestions.length) errors.push("Conflicting requirements must become blocking questions.");
  return errors;
}

export function validateScenarios(spec: Spec, set: ScenarioSet): string[] {
  const errors: string[] = [];
  const known = new Set(spec.requirements.flatMap((r) => r.criteria.map((c) => c.id)));
  const covered = new Set(set.scenarios.flatMap((s) => s.criteria));
  const ids = set.scenarios.map((s) => s.id);
  if (new Set(ids).size !== ids.length) errors.push("Scenario ids must be unique.");
  for (const c of covered) if (!known.has(c)) errors.push(`Unknown criterion ${c}.`);
  const excused = new Set(set.uncovered.map((u) => u.criterion));
  for (const c of known) if (!covered.has(c) && !excused.has(c)) errors.push(`Criterion ${c} has no scenario and no stated reason.`);
  for (const c of excused) if (covered.has(c)) errors.push(`${c} is listed as uncovered but a scenario claims it. Keep the scenario only if it really checks ${c}; otherwise remove ${c} from that scenario.`);
  if (excused.size > Math.max(1, known.size / 5)) errors.push(`${excused.size} of ${known.size} criteria are excused. Check the observable part of each with the steps available.`);
  if (!set.scenarios.some((s) => s.kind === "negative" || s.kind === "boundary")) errors.push("No scenario has the kind negative or boundary. Add some, or label the ones that are.");
  for (const s of set.scenarios) {
    const asserts = s.steps.some((st) =>
      st.type === "run" || st.type === "http" || st.type === "readFile" || st.type === "startFails" || (st.type === "browser" && (st.action.startsWith("expect") || st.action === "a11y")));
    const browser = s.steps.some((x) => x.type === "browser"), most = browser ? 30 : 15;
    if (s.steps.length > most) errors.push(`${s.id} has ${s.steps.length} steps. Test one behaviour per scenario, in at most ${most} steps, so one failure does not hide others.`);
    if (!asserts) errors.push(`${s.id} asserts nothing.`);
    for (const st of s.steps) {
      const patterns = st.type === "run" ? st.stdoutMatches : [];
      for (const p of patterns) try { new RegExp(p, "m"); } catch { errors.push(`${s.id} has an invalid regex: ${p}`); }
      if (st.type === "run" || st.type === "http") for (const j of st.json) {
        if (j.valueJson !== null) try { JSON.parse(j.valueJson); } catch { errors.push(`${s.id}: valueJson is not valid JSON: ${j.valueJson}`); }
      }
      if ((st.type === "writeFile" || st.type === "readFile") && (st.path.startsWith("/") || st.path.includes(".."))) errors.push(`${s.id}: file paths must stay inside the scenario directory.`);
    }
  }
  return errors;
}

export function validatePlan(spec: Spec, plan: Plan, hasConfig: boolean): string[] {
  const errors: string[] = [];
  const ids = new Set(plan.tasks.map((t) => t.id));
  if (ids.size !== plan.tasks.length) errors.push("Task ids must be unique.");
  const reqs = new Set(spec.requirements.map((r) => r.id));
  const covered = new Set(plan.tasks.flatMap((t) => t.requirements));
  for (const r of reqs) if (!covered.has(r)) errors.push(`Requirement ${r} has no task.`);
  for (const r of covered) if (!reqs.has(r)) errors.push(`Unknown requirement ${r}.`);
  for (const t of plan.tasks) for (const d of t.dependsOn) if (!ids.has(d)) errors.push(`${t.id} depends on unknown ${d}.`);
  if (hasCycle(plan.tasks)) errors.push("Task dependencies contain a cycle.");
  if (!hasConfig && !plan.project) errors.push("A new app needs `project`.");
  if (plan.project && spec.surface !== "http" && spec.surface !== "browser" && !plan.project.cli && !plan.project.server) errors.push("`project` needs a cli or server entry point.");
  if (plan.project && (spec.surface === "http" || spec.surface === "browser") && !plan.project.server) errors.push("`project.server` is required for this surface.");
  return errors;
}

function hasCycle(tasks: Task[]): boolean {
  const done = new Set<string>();
  let left = tasks;
  while (left.length) {
    const ready = left.filter((t) => t.dependsOn.every((d) => done.has(d) || !tasks.some((x) => x.id === d)));
    if (!ready.length) return true;
    ready.forEach((t) => done.add(t.id));
    left = left.filter((t) => !done.has(t.id));
  }
  return false;
}
