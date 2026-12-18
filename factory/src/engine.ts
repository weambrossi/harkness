import fs from "node:fs";
import path from "node:path";
import type { z } from "zod";
import { candidates, ESCALATED_IMPLEMENTER, invoke, promptFor, type AgentReply, type RoleName } from "./agents.ts";
import { startCheckServer, type CheckServer } from "./checktool.ts";
import { runGates } from "./gates.ts";
import { commit, createWorkspace, git, mergeCommit, openWorkspace, removeWorkspace, show, stagedChanges, tryGit } from "./git.ts";
import { specMarkdown, writeReport } from "./report.ts";
import { exec, shell, type Workspace } from "./sandbox.ts";
import { runScenarios, type ScenarioResult } from "./scenarios.ts";
import { Adjudication, Config, Plan, Review, ScenarioSet, Spec, validatePlan, validateScenarios, validateSpec, WorkResult, type CheckName, type Task } from "./schema.ts";
import { STAGES, Store, type FailureCategory, type Run, type RunStatus, type Stage, type TaskRow } from "./store.ts";
import { canonical, factoryHome, FactoryError, globsOverlap, sha256, sleep, tail } from "./util.ts";
import { bad, checkNames, loadConfig, record, runCheck, runChecks, setup, type CheckResult } from "./verify.ts";

/** Stops the run in a named state. Anything else thrown is a factory bug or an unreachable environment. */
export class Halt extends Error {
  status: RunStatus;
  constructor(status: RunStatus, reason: string) { super(reason); this.status = status; }
}
interface Failure { category: FailureCategory; summary: string; evidence: string; freshStart?: boolean }

const DIFF_CAP = 120_000;
/** Everyone but the implementer returns one document, so silence past this means a hung call. */
const JUDGE_TIMEOUT_MIN = 15;
const signatureOf = (f: Failure): string => sha256(`${f.category}\n${f.evidence.replace(/\d+(\.\d+)?/g, "#").replace(/\/[\w./-]+/g, "/…").slice(0, 3000)}`).slice(0, 12);

export class Engine {
  private abort = new AbortController();
  private mergeLock: Promise<unknown> = Promise.resolve();
  readonly id: string;
  private store: Store;
  private log: (line: string) => void;
  constructor(store: Store, id: string, log: (line: string) => void = () => {}) { this.store = store; this.id = id; this.log = log; }

  // ---- Driving ----

  /** Runs until the work is verified or something outside the factory is needed. Safe to call again after any crash. */
  async drive(): Promise<Run> {
    const { store, id } = this;
    const run = store.run(id);
    if (["cancelled", "released", "rolled_back"].includes(run.status)) throw new FactoryError(`Run ${id} is ${run.status}.`);
    store.acquireLease(id);
    this.recoverInterrupted();
    store.setRun(id, { status: "running", reason: "", cancel: 0 });
    const watch = setInterval(() => { if (store.run(id).cancel) this.abort.abort(); }, 500);
    const stop = () => this.abort.abort();
    process.once("SIGINT", stop); process.once("SIGTERM", stop);
    try {
      for (;;) {
        const r = this.run();
        this.checkAborted();
        if (r.stage !== "specify") this.requireAgreement(r);
        this.log(`▸ ${r.stage}`);
        const next = await this.stage(r.stage);
        if (next === "done") { store.setRun(id, { status: "verified", reason: "Verified. Review the report, then run `factory release`." }); break; }
        store.setRun(id, { stage: next });
      }
    } catch (e) {
      if (e instanceof Halt) store.setRun(id, { status: e.status, reason: e.message });
      else if (this.abort.signal.aborted) store.setRun(id, store.run(id).cancel ? { status: "cancelled", reason: "Cancelled." } : { status: "paused", reason: "Interrupted. Continue with `factory resume`." });
      else {
        const m = (e as Error).message;
        store.addFailure({ run_id: id, task_id: "", category: "infrastructure", signature: sha256(m).slice(0, 12), summary: m.slice(0, 300), evidence: (e as Error).stack ?? m });
        store.setRun(id, { status: "paused", reason: `The factory hit an unexpected error: ${m}` });
      }
    } finally {
      clearInterval(watch);
      process.removeListener("SIGINT", stop); process.removeListener("SIGTERM", stop);
      const end = store.run(id);
      if (end.status === "cancelled") this.cleanup();
      writeReport(store, id);
      store.releaseLease(id);
    }
    return store.run(id);
  }

  private run(): Run { return this.store.run(this.id); }
  private checkAborted(): void {
    if (this.abort.signal.aborted) throw new Halt(this.run().cancel ? "cancelled" : "paused", this.run().cancel ? "Cancelled." : "Interrupted. Continue with `factory resume`.");
  }
  private recoverInterrupted(): void {
    for (const c of this.store.calls(this.id)) if (c.status === "running") this.store.endCall(c.id, { status: "interrupted", error_category: "interrupted", error: "The factory process stopped during this call." });
    for (const t of this.store.tasks(this.id)) if (t.status === "running") {
      // An interrupted attempt says nothing about the approach, so it does not use up the budget.
      this.store.setTask(this.id, t.id, { status: "pending", attempts: Math.max(0, t.attempts - 1) });
      this.store.addFailure({ run_id: this.id, task_id: t.id, category: "interrupted", signature: "interrupted", summary: "Interrupted mid-task; restarted from the last good commit.", evidence: "" });
    }
  }
  /** Agreement is recorded per document version, so a revised spec must be agreed again. */
  private requireAgreement(r: Run): void {
    const spec = this.store.doc(this.id, "spec")!;
    if (!spec.agreed) {
      if (!r.auto) throw new Halt("waiting", `Review the specification (\`factory inspect ${this.id} spec\`), then run \`factory plan ${this.id}\`.`);
      this.store.agree(this.id, "spec", "auto policy");
    }
    if (STAGES.indexOf(r.stage) >= STAGES.indexOf("build")) {
      if (!this.store.doc(this.id, "plan")!.agreed) {
        const gaps = this.store.doc(this.id, "scenarios")!.value.uncovered;
        if (!r.auto) throw new Halt("waiting", `Review the plan (\`factory inspect ${this.id} plan\`), then run \`factory run ${this.id}\`.${gaps.length ? `\nThese criteria will NOT be independently checked:\n${gaps.map((g) => `- ${g.criterion}: ${g.reason}`).join("\n")}` : ""}`);
        this.store.agree(this.id, "plan", "auto policy");
      }
    }
  }
  private stage(stage: Stage): Promise<Stage | "done"> {
    return { specify: () => this.specify(), scenarios: () => this.scenarios(), plan: () => this.plan(), build: () => this.build(), accept: () => this.accept(), review: () => this.review(), package: () => this.package() }[stage]();
  }

  // ---- Agent calls: budgets, fallback, evidence ----

  private limits(): Config["limits"] {
    const ws = this.wsDir("main");
    const config = (fs.existsSync(ws) && loadConfig(ws)) || (this.hasBase() && loadConfig(this.wsDir("base")));
    return config ? config.limits : Config.parse({ checks: { test: "true" } }).limits;
  }
  private async agent<T>(role: RoleName, prompt: string, schema: z.ZodType<T>, o: { cwd: string; tmp: string; task?: string; model?: string; checks?: CheckServer; meta?: Record<string, unknown> }): Promise<AgentReply<T>> {
    let last: AgentReply<T> | null = null;
    for (const who of candidates(role, o.model)) {
      for (let attempt = 0; attempt < 3; attempt++) {
        this.checkAborted();
        this.enforceBudget();
        const { version } = promptFor(role);
        const call = this.store.startCall({ run_id: this.id, task_id: o.task ?? "", role, provider: who.provider, model: who.model, prompt_version: version });
        this.log(`  ${role} · ${who.provider} ${who.model}${o.task ? ` · ${o.task}` : ""}`);
        const t0 = Date.now(), live = this.store.artifact(this.id, `agents/${call}-${role}.live.jsonl`, "");
        const timeoutMs = Math.min(role === "implementer" ? Infinity : JUDGE_TIMEOUT_MIN, this.limits().agentTimeoutMin) * 60_000;
        const r = await invoke({ role, prompt, schema, cwd: o.cwd, tmp: o.tmp, model: o.model, checks: o.checks, timeoutMs, live, signal: this.abort.signal, meta: { run: this.id, task: o.task, ...o.meta } }, who);
        const artifact = this.store.artifact(this.id, `agents/${call}-${role}.txt`, `# Prompt\n${prompt}\n\n# Output\n${r.ok ? JSON.stringify(r.output, null, 2) : r.message}\n\n# Transcript\n${r.transcript}`);
        this.store.endCall(call, { status: r.ok ? "ok" : "failed", ms: Date.now() - t0, input_tokens: r.usage.input, output_tokens: r.usage.output, cached_tokens: r.usage.cached, cost_usd: r.usage.costUsd, turns: r.usage.turns, tool_calls: r.usage.toolCalls, error_category: r.ok ? "" : r.category, error: r.ok ? "" : r.message.slice(0, 500), artifact });
        if (r.ok) return r;
        last = r;
        this.checkAborted();
        this.store.addFailure({ run_id: this.id, task_id: o.task ?? "", category: r.category, signature: signatureOf({ ...r, summary: "", evidence: r.message }), summary: `${role} (${who.provider}): ${r.message.slice(0, 200)}`, evidence: r.message });
        if (role === "implementer" && r.message.startsWith("Timed out")) return r; // counts as an attempt at the task
        if (r.message.startsWith("Timed out")) break;
        if (r.category === "resource_exhaustion" || r.category === "permission") break; // another try will not help; another provider might
        await sleep(process.env.FACTORY_SCRIPTED_AGENTS ? 10 : 3000 * 2 ** attempt);
      }
    }
    if (!last) throw new Halt("waiting", `No provider is available for ${role}. Run \`factory doctor\`.`);
    if (!last.ok && last.message.startsWith("Timed out")) throw new Halt("paused", `${role} timed out on every provider. Run \`factory resume\` to try again.`);
    if (!last.ok && last.category === "resource_exhaustion") throw new Halt("paused", `The plan's usage limit was reached (${last.message.slice(0, 160)}). Progress is saved; run \`factory resume\` after it resets.`);
    if (!last.ok && last.category === "permission") throw new Halt("waiting", `Sign in again, then \`factory resume\`: ${last.message.slice(0, 200)}`);
    return last;
  }
  private async must<T>(role: RoleName, prompt: string, schema: z.ZodType<T>, o: Parameters<Engine["agent"]>[3]): Promise<T> {
    const r = await this.agent(role, prompt, schema, o);
    if (!r.ok) throw new Halt("paused", `${role} failed repeatedly: ${r.message.slice(0, 300)}`);
    return r.output;
  }
  /** Ask, validate with code, and return the errors to the agent. Bounded. */
  private async validated<T>(role: RoleName, prompt: string, schema: z.ZodType<T>, o: Parameters<Engine["agent"]>[3], validate: (v: T) => string[] | Promise<string[]>): Promise<T> {
    let errors: string[] = [], previous: T | null = null;
    for (let i = 0; i < 3; i++) {
      const out: T = await this.must(role, previous ? `${prompt}\n\n# Your previous answer was rejected\n${errors.map((e) => `- ${e}`).join("\n")}\n\nPrevious answer:\n${JSON.stringify(previous)}\n\nReturn a corrected, complete answer.` : prompt, schema, o);
      errors = await validate(out);
      if (!errors.length) return out;
      previous = out;
      this.store.addFailure({ run_id: this.id, task_id: "", category: "evaluation", signature: sha256(errors.join()).slice(0, 12), summary: `${role} output failed validation: ${errors[0]}`, evidence: errors.join("\n") });
      this.log(`  rejected: ${errors[0]}`);
    }
    throw new Halt("waiting", `${role} could not produce a valid result: ${errors.slice(0, 3).join(" ")}`);
  }
  private enforceBudget(): void {
    const l = this.limits(), calls = this.store.calls(this.id);
    const spent = calls.reduce((s, c) => s + c.cost_usd, 0);
    const extra = 1 + this.store.approvals(this.id).filter((a) => a.kind === "budget" && a.status === "approved").length;
    if (calls.length >= l.agentCalls * extra || spent >= l.costUsd * extra) {
      const a = this.store.requestApproval(this.id, "budget", `Extend past ${l.agentCalls * extra} agent calls or $${l.costUsd * extra} estimated (used ${calls.length} calls, $${spent.toFixed(2)})`);
      throw new Halt("waiting", `Budget reached. Approve more with \`factory approve ${a.id}\`.`);
    }
  }

  // ---- Workspaces ----

  private wsDir(name: string): string { return path.join(factoryHome(), "ws", this.id, name); }
  private hasBase(): boolean { return fs.existsSync(this.wsDir("base")); }
  private base(): Workspace { return this.hasBase() ? openWorkspace(this.run().product, this.wsDir("base")) : createWorkspace(this.run().product, this.wsDir("base"), null, this.run().base_sha); }
  private main(): Workspace { return openWorkspace(this.run().product, this.wsDir("main")); }
  private scratch(name: string): { cwd: string; tmp: string } {
    const cwd = this.wsDir(`${name}-empty`), tmp = `${cwd}.tmp`;
    fs.rmSync(cwd, { recursive: true, force: true });
    fs.mkdirSync(cwd, { recursive: true }); fs.mkdirSync(tmp, { recursive: true });
    return { cwd, tmp };
  }
  cleanup(): void {
    const dir = path.join(factoryHome(), "ws", this.id);
    if (!fs.existsSync(dir)) return;
    const { product } = this.run();
    for (const name of fs.readdirSync(dir)) if (!name.endsWith(".tmp")) removeWorkspace(product, path.join(dir, name));
    for (const t of this.store.tasks(this.id)) tryGit(product, "branch", "-D", `${this.run().branch}-${t.id}`);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  private async ready(ws: Workspace, config: Config, where: string): Promise<void> {
    const r = await setup(ws, config, this.abort.signal);
    this.checkAborted();
    if (bad(r)) {
      this.store.addFailure({ run_id: this.id, task_id: "", category: "dependency", signature: signatureOf({ category: "dependency", summary: "", evidence: r.detail }), summary: `Setup failed in ${where}`, evidence: r.detail });
      record(this.store, this.id, "", "setup", git(ws.dir, "rev-parse", "HEAD"), [r]);
      throw new Halt("paused", `Setup failed twice in ${where}, so no agent was started. Fix the cause and run \`factory resume\`.\n${tail(r.detail, 600)}`);
    }
  }

  // ---- Stages ----

  private notes(): string {
    const notes = this.store.events(this.id).filter((e) => e.type === "human.note").map((e) => `- ${(JSON.parse(e.data) as { text: string }).text}`);
    return notes.length ? `\n\n# Answers and feedback from the person\n${notes.join("\n")}` : "";
  }

  private async specify(): Promise<Stage> {
    const run = this.run(), ws = this.base();
    const files = git(ws.dir, "ls-files").split("\n").filter(Boolean);
    const config = loadConfig(ws.dir);
    const earlier = this.store.doc(this.id, "spec");
    const prompt = `# Request\n${run.request}\n${run.kind_hint ? `\nThe person says this is a ${run.kind_hint}.\n` : ""}${this.notes()}\n\n# Repository\n${files.length ? `An existing product with ${files.length} tracked files is in the current directory. Read what you need.\nEntry points: ${JSON.stringify({ cli: config?.cli, server: config?.server?.command })}` : "Empty. This is a new app."}${earlier ? `\n\n# Earlier version to revise\nKeep the ids of requirements that still apply.\n${JSON.stringify(earlier.value)}` : ""}`;
    const spec = await this.validated("analyst", prompt, Spec, { cwd: ws.dir, tmp: ws.tmp }, (s) => validateSpec(s));
    this.store.addDoc(this.id, "spec", spec);
    this.store.artifact(this.id, "spec.md", specMarkdown(spec));
    if (spec.blockingQuestions.length) {
      const q = spec.blockingQuestions.map((b, i) => `${i + 1}. ${b.question}${b.options.length ? ` (${b.options.join(" / ")})` : ""}\n   ${b.whyItMatters}`).join("\n");
      throw new Halt("waiting", `The request can be read in ways that lead to different products.\n${q}\nReply with \`factory answer ${this.id} "..."\`.`);
    }
    return "scenarios";
  }

  private async scenarios(): Promise<Stage> {
    const spec = this.store.doc(this.id, "spec")!.value;
    const ws = this.base(), config = loadConfig(ws.dir);
    if (config) {
      await this.ready(ws, config, "the starting revision");
      const results = await runChecks(ws, config, this.abort.signal);
      this.checkAborted();
      record(this.store, this.id, "", "baseline", this.run().base_sha, results);
      const broken = results.filter((r) => r.status === "failed" || r.status === "blocked");
      if (broken.length) throw new Halt("waiting", `The starting revision already fails: ${broken.map((b) => b.name).join(", ")}. Fix that first, so a new failure can be told apart from an old one.\n${tail(broken[0]!.detail, 600)}`);
    }
    const shots = path.join(this.store.runDir(this.id), "baseline");
    const author = this.scratch("author");
    const set = await this.validated("scenario_author", `# Specification\n${JSON.stringify(spec)}`, ScenarioSet, author, async (s) => {
      const errors = validateScenarios(spec, s);
      if (errors.length || !config) return errors;
      // The starting revision is an oracle: preserved behaviour must already pass, and a change must not.
      const before = await runScenarios(s.scenarios, ws, config, shots, this.abort.signal);
      record(this.store, this.id, "", "baseline_acceptance", this.run().base_sha, before.map(asCheck));
      for (const r of before) {
        const kind = s.scenarios.find((x) => x.id === r.id)!.kind;
        if ((spec.kind === "refactor" || kind === "regression") && r.status !== "passed") errors.push(`${r.id} describes behaviour that must stay the same, but it fails on the current product, so its expectation is wrong. ${r.detail}`);
      }
      if (!errors.length && (spec.kind === "bug" || spec.kind === "feature") && before.every((r) => r.status === "passed")) errors.push("Every scenario already passes before the change, so they cannot detect whether it was made.");
      return errors;
    });
    this.store.addDoc(this.id, "scenarios", set);
    this.store.agree(this.id, "scenarios", "factory lock");
    return "plan";
  }

  private async plan(): Promise<Stage> {
    const spec = this.store.doc(this.id, "spec")!.value, ws = this.base(), config = loadConfig(ws.dir);
    const prompt = `# Agreed specification\n${JSON.stringify(spec)}\n\n# Product\n${config ? `Existing. Locked config: ${JSON.stringify(config)}` : "New. Provide `project`."}${this.notes()}${lessons(ws.dir)}`;
    const plan = await this.validated("planner", prompt, Plan, { cwd: ws.dir, tmp: ws.tmp }, (p) => validatePlan(spec, p, !!config));
    this.store.addDoc(this.id, "plan", plan);
    this.store.clearTasks(this.id);
    return "build";
  }

  private async build(): Promise<Stage> {
    const run = this.run(), plan = this.store.doc(this.id, "plan")!.value;
    const config = await this.prepareRunBranch(run, plan);
    if (!this.store.tasks(this.id).length) this.store.addTasks(this.id, plan.tasks, "plan");
    if (plan.newDependencies.length && config.approvals.dependencies === "manual" && run.auto) {
      const a = this.store.requestApproval(this.id, "dependency", plan.newDependencies.map((d) => `${d.name}: ${d.why}`).join("; "));
      if (a.status === "rejected") throw new Halt("waiting", `The new dependencies were rejected. Run \`factory revise ${this.id} "..."\` with guidance.`);
      if (a.status !== "approved") throw new Halt("waiting", `New dependencies need your approval (${a.detail}). \`factory approve ${a.id}\``);
    }
    const active = new Map<string, Promise<void>>();
    let halted: unknown = null;
    for (;;) {
      const rows = this.store.tasks(this.id);
      const done = new Set(rows.filter((t) => t.status === "merged").map((t) => t.id));
      if (done.size === rows.length) break;
      if (!halted && !this.abort.signal.aborted) {
        for (const t of rows) {
          if (active.size >= config.limits.concurrency) break;
          if (t.status === "merged" || active.has(t.id) || !t.task.dependsOn.every((d) => done.has(d))) continue;
          // Tasks that may touch the same files never run at the same time.
          if (rows.some((o) => active.has(o.id) && globsOverlap(o.task.files, t.task.files))) continue;
          active.set(t.id, this.task(t, config, plan).catch((e) => { halted ??= e; }).finally(() => active.delete(t.id)));
        }
      }
      if (!active.size) { if (halted) throw halted; this.checkAborted(); throw new Halt("failed", "No task can start. The plan's dependencies cannot be satisfied."); }
      await Promise.race(active.values());
    }
    return "accept";
  }

  private async prepareRunBranch(run: Run, plan: Plan): Promise<Config> {
    const dir = this.wsDir("main");
    if (fs.existsSync(dir) && tryGit(run.product, "rev-parse", "--verify", run.branch)) {
      const ws = this.main();
      git(ws.dir, "reset", "-q", "--hard", run.branch);
      return loadConfig(ws.dir)!;
    }
    const exists = tryGit(run.product, "rev-parse", "--verify", `refs/heads/${run.branch}`);
    const ws = createWorkspace(run.product, dir, run.branch, exists ?? run.base_sha);
    if (!loadConfig(ws.dir)) {
      const project = plan.project!;
      const config = Config.parse({ setup: project.setup, checks: project.checks, cli: project.cli, server: project.server, architecture: project.architecture });
      fs.writeFileSync(path.join(ws.dir, "factory.config.json"), `${JSON.stringify(config, null, 2)}\n`);
      if (!fs.existsSync(path.join(ws.dir, ".gitignore"))) fs.writeFileSync(path.join(ws.dir, ".gitignore"), "node_modules/\ndist/\ncoverage/\ndata/\n.env*\n.DS_Store\n");
    }
    const spec = this.store.doc(this.id, "spec")!;
    const doc = path.join(ws.dir, "docs", "factory", this.id);
    fs.mkdirSync(doc, { recursive: true });
    fs.writeFileSync(path.join(doc, "spec.json"), `${JSON.stringify(spec.value, null, 2)}\n`);
    fs.writeFileSync(path.join(doc, "spec.md"), specMarkdown(spec.value));
    fs.writeFileSync(path.join(doc, "plan.md"), planMarkdown(plan));
    commit(ws.dir, `Factory ${this.id}: agree the spec and plan for ${spec.value.title}\n\nFactory-Run: ${this.id}`);
    const config = loadConfig(ws.dir)!;
    if (fs.existsSync(path.join(ws.dir, "package.json"))) await this.ready(ws, config, "the run branch");
    return config;
  }

  // ---- One task: attempt, gate, check, commit, merge ----

  private async task(row: TaskRow, config: Config, plan: Plan): Promise<void> {
    const { store, id } = this, run = this.run(), t = row.task, greenfield = !loadConfig(this.base().dir);
    const branch = `${run.branch}-${t.id}`, dir = this.wsDir(t.id);
    let attempts = row.attempts, feedback = row.feedback, fresh = true, model: string | undefined;
    let ws: Workspace | null = null, base = "";
    const seen = new Map<string, number>();
    while (attempts < config.limits.attemptsPerTask) {
      this.checkAborted();
      if (fresh || !ws) {
        base = git(run.product, "rev-parse", run.branch);
        ws = createWorkspace(run.product, dir, branch, base);
        if (!greenfield || fs.existsSync(path.join(ws.dir, "package.json"))) await this.ready(ws, config, t.id);
        fresh = false;
      }
      attempts++;
      store.setTask(id, t.id, { status: "running", attempts, base_sha: base });
      const failure = await this.attempt(row, ws, base, config, plan, feedback, greenfield, model);
      if (!failure) {
        store.setTask(id, t.id, { status: "merged", commit_sha: git(ws.dir, "rev-parse", "HEAD"), feedback: "" });
        store.resolveFailures(id, t.id);
        removeWorkspace(run.product, dir);
        this.log(`  ✓ ${t.id} ${t.title}`);
        return;
      }
      const signature = signatureOf(failure), times = (seen.get(signature) ?? 0) + 1;
      seen.set(signature, times);
      store.addFailure({ run_id: id, task_id: t.id, category: failure.category, signature, summary: failure.summary, evidence: failure.evidence });
      this.log(`  ✗ ${t.id} attempt ${attempts}: ${failure.summary.split("\n")[0]}`);
      feedback = `${failure.summary}\n\n${tail(failure.evidence, 8000)}`;
      if (times >= 3) { store.setTask(id, t.id, { status: "failed", feedback }); throw new Halt("failed", `${t.id} stalled: the same failure came back three times. ${failure.summary}`); }
      if (times === 2) {
        feedback = `Two attempts ended in the same failure, so the workspace was reset. Do not repeat that approach; find the root cause first.\n\n${feedback}`;
        fresh = true;
      }
      if (times === 2 || attempts >= 2) model = ESCALATED_IMPLEMENTER;
      if (failure.freshStart) fresh = true;
      store.setTask(id, t.id, { status: "pending", feedback });
    }
    store.setTask(id, t.id, { status: "failed", feedback });
    throw new Halt("failed", `${t.id} (${t.title}) used its ${config.limits.attemptsPerTask} attempts. Last failure: ${feedback.split("\n")[0]}. Give guidance with \`factory answer ${id} "..."\`.`);
  }

  private async attempt(row: TaskRow, ws: Workspace, base: string, config: Config, plan: Plan, feedback: string, greenfield: boolean, model?: string): Promise<Failure | null> {
    const t = row.task, spec = this.store.doc(this.id, "spec")!.value;
    const checks = await startCheckServer(ws.dir, checkNames(config), async (name) => {
      const r = await runCheck(name as CheckName, ws, config, this.abort.signal);
      return `${r.status.toUpperCase()} (${Math.round(r.ms)} ms)\n${r.detail}`;
    });
    let reply: AgentReply<WorkResult>;
    try {
      reply = await this.agent("implementer", this.taskPrompt(t, spec, plan, config, feedback, ws.dir), WorkResult, { cwd: ws.dir, tmp: ws.tmp, task: t.id, model, checks, meta: { attempt: row.attempts, origin: row.origin, feedback, title: t.title } });
    } finally { await checks.close(); }
    if (!reply.ok) return { category: reply.category, summary: "The agent did not finish.", evidence: reply.message, freshStart: true };
    if (reply.output.status === "blocked") {
      this.store.setTask(this.id, t.id, { status: "blocked" });
      const category: FailureCategory = reply.output.blockedKind === "needs_permission" ? "permission" : reply.output.blockedKind ?? "spec_ambiguity";
      this.store.addFailure({ run_id: this.id, task_id: t.id, category, signature: "blocked", summary: `${t.id} is blocked: ${reply.output.blockedReason}`, evidence: reply.output.summary });
      throw new Halt("waiting", `${t.id} needs a decision: ${reply.output.blockedReason}\nReply with \`factory answer ${this.id} "..."\`.`);
    }
    const changes = stagedChanges(ws, base);
    if (!changes.length) return { category: "implementation_defect", summary: "The agent reported success but changed nothing.", evidence: reply.output.summary };
    const violations = runGates({ ws, base, changes, allowed: t.files, config, plan, approvedDependencies: plan.newDependencies.map((d) => d.name), greenfield });
    record(this.store, this.id, t.id, "gates", base, [{ name: "gates", ms: 0, status: violations.length ? "failed" : "passed", detail: violations.map((v) => `${v.gate} · ${v.file}: ${v.detail}`).join("\n") || `${changes.length} changed file(s) passed every gate.` }]);
    if (violations.length) {
      const names = [...new Set(violations.map((v) => v.gate))].join(", ");
      return { category: "gate_violation", summary: `Rejected by the ${names} gate`, evidence: violations.map((v) => `- ${v.file}: ${v.detail}`).join("\n") };
    }
    if (changes.some((c) => /(^|\/)(package(-lock)?\.json|pnpm-lock\.yaml)$/.test(c.file))) await this.ready(ws, config, t.id);
    const results = await runChecks(ws, config, this.abort.signal);
    this.checkAborted();
    const sha = commit(ws.dir, `${t.title}\n\n${reply.output.summary.slice(0, 600)}\n\nFactory-Run: ${this.id}\nFactory-Task: ${t.id}\nRequirements: ${t.requirements.join(", ")}`);
    record(this.store, this.id, t.id, "task", sha, results);
    const failed = results.filter(bad);
    if (failed.length) return { category: failed.some((f) => f.status === "blocked") ? "environment" : "implementation_defect", summary: `Checks did not pass: ${failed.map((f) => `${f.name} ${f.status}`).join(", ")}`, evidence: failed.map((f) => `## ${f.name}\n${f.detail}`).join("\n\n") };
    return this.merge(t, ws, base, config);
  }

  /** A merge queue of one. The merged result is checked, not just each side. */
  private merge(t: Task, ws: Workspace, base: string, config: Config): Promise<Failure | null> {
    const job = this.mergeLock.then(async (): Promise<Failure | null> => {
      const main = this.main(), before = git(main.dir, "rev-parse", "HEAD");
      const diff = () => tail(git(ws.dir, "diff", base, "HEAD"), 6000);
      const r = mergeCommit(main.dir, `${this.run().branch}-${t.id}`, `Merge ${t.id}: ${t.title}\n\nFactory-Run: ${this.id}\nFactory-Task: ${t.id}`);
      if (!r.ok) return { category: "integration_conflict", summary: `Conflicts with work merged meanwhile in ${r.files.join(", ")}`, evidence: `The workspace now starts from the merged code. Redo the task on top of it. Your earlier change was:\n${diff()}`, freshStart: true };
      const deps = git(main.dir, "diff", "--name-only", before, "HEAD").split("\n").some((f) => /package(-lock)?\.json$/.test(f));
      if (deps) await this.ready(main, config, "the run branch");
      if (before !== base) {
        const results = await runChecks(main, config, this.abort.signal);
        record(this.store, this.id, t.id, "integration", r.sha, results);
        const failed = results.filter(bad);
        if (failed.length) {
          git(main.dir, "reset", "-q", "--hard", before);
          if (this.abort.signal.aborted) this.checkAborted();
          return { category: "integration_conflict", summary: `Passed alone but broke ${failed.map((f) => f.name).join(", ")} once merged`, evidence: `${failed.map((f) => f.detail).join("\n")}\n\nThe merge was undone. The workspace now starts from the merged code. Your earlier change was:\n${diff()}`, freshStart: true };
        }
      }
      return null;
    });
    this.mergeLock = job.catch(() => undefined);
    return job;
  }

  private taskPrompt(t: Task, spec: Spec, plan: Plan, config: Config, feedback: string, dir: string): string {
    return [
      `# Task ${t.id}: ${t.title}\n${t.description}\n\nDone when:\n${t.doneWhen.map((d) => `- ${d}`).join("\n")}`,
      `# Files you may create or change\n${t.files.join("\n")}`,
      `# Requirements\n${JSON.stringify(spec.requirements.filter((r) => t.requirements.includes(r.id)))}`,
      `# Public interface (exact)\n${spec.publicInterface}`,
      `# Constraints and non-goals\n${JSON.stringify({ kind: spec.kind, constraints: spec.constraints, nonGoals: spec.nonGoals, edgeCases: spec.edgeCases, failureScenarios: spec.failureScenarios })}`,
      `# Design\n${plan.design}\n\nOther tasks: ${plan.tasks.filter((x) => x.id !== t.id).map((x) => `${x.id} ${x.title} (${x.files.join(", ")})`).join("; ") || "none"}`,
      `# Project\nChecks: ${checkNames(config).join(", ")}. Entry points: ${JSON.stringify({ cli: config.cli, server: config.server })}. Architecture rules: ${JSON.stringify(config.architecture)}. Approved new dependencies: ${plan.newDependencies.map((d) => d.name).join(", ") || "none"}.`,
      feedback && `# What went wrong before\n${feedback}`,
      this.notes().trim(), lessons(dir).trim(),
    ].filter(Boolean).join("\n\n");
  }

  // ---- Independent acceptance ----

  private async accept(): Promise<Stage> {
    const { store, id } = this, run = this.run(), head = git(run.product, "rev-parse", run.branch);
    await this.applyScenarioChanges();
    const spec = store.doc(id, "spec")!, set = store.doc(id, "scenarios")!.value;
    const committed = show(run.product, head, `docs/factory/${id}/spec.json`);
    if (!committed || sha256(canonical(JSON.parse(committed))) !== spec.sha) throw new Halt("failed", "The specification in the branch no longer matches the agreed one.");

    // A fresh checkout proves the result does not depend on leftovers from the build.
    const ws = createWorkspace(run.product, this.wsDir("verify"), null, head), config = loadConfig(ws.dir)!;
    await this.ready(ws, config, "the clean verification checkout");
    const checks = await runChecks(ws, config, this.abort.signal);
    this.checkAborted();
    checks.push(await this.redCheck(spec.value, config, head));
    record(store, id, "", "integration", head, checks);
    this.log(`  checks: ${checks.map((c) => `${c.name} ${c.status}`).join(", ")}`);

    const results = await runScenarios(set.scenarios, ws, config, path.join(store.runDir(id), "screenshots"), this.abort.signal);
    this.checkAborted();
    record(store, id, "", "acceptance", head, results.map(asCheck));
    const old: ScenarioResult[] = [];
    for (const other of store.runs(run.product)) {
      if (other.status !== "released" || other.id === id) continue;
      const retired = new Set(store.approvals(id).filter((a) => a.kind === "retire_scenario" && a.status === "approved").map((a) => a.detail.split(" ")[0]));
      const list = store.doc(other.id, "scenarios")!.value.scenarios.filter((s) => !retired.has(`${other.id}/${s.id}`));
      old.push(...(await runScenarios(list, ws, config, path.join(store.runDir(id), "regression", other.id), this.abort.signal)).map((r) => ({ ...r, id: `${other.id}/${r.id}` })));
    }
    this.checkAborted();
    record(store, id, "", "regression", head, old.map(asCheck));
    const all = [...results, ...old];
    this.log(`  acceptance: ${results.filter((r) => r.status === "passed").length}/${results.length} hidden scenarios passed${old.length ? `, regression ${old.filter((r) => r.status === "passed").length}/${old.length}` : ""}`);

    const blocked = all.filter((r) => r.status === "blocked");
    if (blocked.length) throw new Halt("waiting", `Acceptance could not run, so nothing is verified: ${blocked[0]!.detail}`);
    const failedChecks = checks.filter(bad), failed = all.filter((r) => r.status !== "passed");
    if (!failedChecks.length && !failed.length) return "review";

    const signature = sha256([...failedChecks.map((c) => c.name), ...failed.map((f) => f.id)].sort().join()).slice(0, 12);
    const stalled = store.failures(id).filter((f) => f.task_id === "acceptance").at(-1)?.signature === signature;
    store.addFailure({ run_id: id, task_id: "acceptance", category: failed.length ? "implementation_defect" : "integration_conflict", signature, summary: `${failed.length} acceptance scenario(s) and ${failedChecks.length} check(s) failed`, evidence: [...failed, ...failedChecks].map((f) => f.detail).join("\n\n") });
    if (stalled && failed.length) await this.adjudicate(spec.value, failed, set);

    const criteria = new Map(spec.value.requirements.flatMap((r) => r.criteria.map((c) => [c.id, c.text] as const)));
    // The engineer gets the requirement and what the product did, never the hidden expectation.
    const report = [
      ...failed.map((f) => `- ${f.id.includes("/") ? "Behaviour released earlier is now broken" : f.criteria.map((c) => `${c}: ${criteria.get(c)}`).join("; ")}\n  Observed:\n${(f.observed || "(nothing more was captured)").split("\n").map((l) => `    ${l}`).join("\n")}`),
      ...failedChecks.map((c) => `- The ${c.name} check is ${c.status} on the integrated code:\n${c.detail}`),
    ].join("\n");
    const reqs = [...new Set(failed.filter((f) => !f.id.includes("/")).flatMap((f) => f.criteria.map((c) => c.split(".")[0]!)))];
    return this.remediate("acceptance", `Independent acceptance found behaviour that does not meet the requirements. Fix the cause in general and add developer tests for it.\n\n${report}`, reqs);
  }

  /** New tests must fail on the old code. Otherwise they do not test the change. */
  private async redCheck(spec: Spec, config: Config, head: string): Promise<CheckResult> {
    const skip = (detail: string): CheckResult => ({ name: "red", status: "skipped", ms: 0, detail });
    const base = this.base();
    if (spec.kind !== "bug" && spec.kind !== "feature") return skip(`Not applicable to a ${spec.kind}.`);
    if (!loadConfig(base.dir)) return skip("There is no earlier version.");
    const { isTest } = await import("./gates.ts");
    const tests = git(base.dir, "diff", "--name-only", "--diff-filter=AM", this.run().base_sha, head).split("\n").filter((f) => f && isTest(f));
    if (!tests.length) return { name: "red", status: "failed", ms: 0, detail: "The change adds no tests. Add a developer test that fails without it." };
    git(base.dir, "checkout", "-q", head, "--", ...tests);
    try {
      const r = await runCheck("test", base, config, this.abort.signal);
      return r.status === "failed" ? { name: "red", status: "passed", ms: r.ms, detail: `The new tests fail on the old code, as they should: ${tests.join(", ")}` }
        : { name: "red", status: "failed", ms: r.ms, detail: `The new tests also pass on the old code, so they do not test this change: ${tests.join(", ")}` };
    } finally { git(base.dir, "reset", "-q", "--hard", this.run().base_sha); git(base.dir, "clean", "-fdq"); }
  }

  private async adjudicate(spec: Spec, failed: ScenarioResult[], set: ScenarioSet): Promise<void> {
    const own = failed.filter((f) => !f.id.includes("/"));
    if (!own.length) return;
    const cases = own.map((f) => ({ scenario: set.scenarios.find((s) => s.id === f.id), failure: f.detail }));
    const out = await this.must("adjudicator", `# Specification\n${JSON.stringify(spec)}\n\n# Failing scenarios\n${JSON.stringify(cases)}`, Adjudication, this.scratch("judge"));
    this.store.event(this.id, "adjudication", out);
    const wrong = out.verdicts.filter((v) => v.verdict === "scenario_defect" && own.some((f) => f.id === v.scenario));
    const pending = wrong.map((w) => this.store.requestApproval(this.id, "scenario_change", `${w.scenario}: ${w.reason}`)).filter((a) => a.status === "pending");
    if (pending.length) throw new Halt("waiting", `A hidden scenario may be wrong. Only you can change it:\n${pending.map((a) => `${a.id} ${a.detail}`).join("\n")}\nUse \`factory approve <id>\` or \`factory reject <id>\`, then \`factory resume ${this.id}\`.`);
    const vague = out.verdicts.filter((v) => v.verdict === "spec_ambiguity");
    if (vague.length) throw new Halt("waiting", `The specification can be read two ways: ${vague.map((v) => v.reason).join(" ")}\nSettle it with \`factory revise ${this.id} "..."\`.`);
  }

  private async applyScenarioChanges(): Promise<void> {
    const { store, id } = this;
    const applied = new Set(store.events(id).filter((e) => e.type === "scenario.changed").map((e) => (JSON.parse(e.data) as { approval: string }).approval));
    for (const a of store.approvals(id).filter((x) => x.kind === "scenario_change" && x.status === "approved" && !applied.has(x.id))) {
      const spec = store.doc(id, "spec")!.value, set = store.doc(id, "scenarios")!.value, sid = a.detail.split(":")[0]!;
      const next = await this.validated("scenario_author", `# Specification\n${JSON.stringify(spec)}\n\n# Correct one scenario\nA person agreed that ${a.detail}\nReturn the full set with only ${sid} corrected. Everything else must be unchanged.\n${JSON.stringify(set)}`, ScenarioSet, this.scratch("author"), (s) => {
        const errors = validateScenarios(spec, s);
        for (const o of set.scenarios) if (o.id !== sid && canonical(o) !== canonical(s.scenarios.find((x) => x.id === o.id) ?? null)) errors.push(`${o.id} must not change.`);
        return errors;
      });
      store.addDoc(id, "scenarios", next);
      store.agree(id, "scenarios", a.id);
      store.event(id, "scenario.changed", { approval: a.id, scenario: sid });
    }
  }

  private remediate(origin: string, description: string, requirements: string[], extraFiles: string[] = []): Stage {
    const { store, id } = this, n = this.run().remediations + 1, plan = store.doc(id, "plan")!.value, limit = this.limits().remediations;
    if (n > limit) throw new Halt("failed", `Still not acceptable after ${limit} round(s) of fixes. See \`factory report ${id}\`; give guidance with \`factory answer ${id} "..."\`.`);
    store.setRun(id, { remediations: n });
    const all = [...new Set(plan.tasks.flatMap((t) => t.requirements))];
    store.addTasks(id, [{ id: `T${100 + n}`, title: `Fix what ${origin} found, round ${n}`, description, requirements: requirements.length ? requirements : all, dependsOn: [], files: [...new Set([...plan.tasks.flatMap((t) => t.files), ...extraFiles])], doneWhen: ["Every point above is resolved and covered by a developer test."] }], origin);
    return "build";
  }

  // ---- Review and packaging ----

  private async review(): Promise<Stage> {
    const { store, id } = this, run = this.run(), head = git(run.product, "rev-parse", run.branch), spec = store.doc(id, "spec")!.value;
    const ws = openWorkspace(run.product, this.wsDir("verify"));
    if (git(ws.dir, "rev-parse", "HEAD") !== head) return "accept";
    if (reviewAccepted(store, id, head)) return "package";
    await this.audit(ws, head);
    const diff = git(ws.dir, "diff", run.base_sha, head, "--", ".", ":!docs/factory", ":!*lock.json", ":!pnpm-lock.yaml");
    const reviews = store.events(id).filter((e) => e.type === "review").map((e) => (JSON.parse(e.data) as { findings: Review["findings"] }).findings);
    const earlier = reviews.length ? `\n\n# Earlier reviews of this change (round ${reviews.length + 1})\nCheck that each blocker is fixed.\n${JSON.stringify(reviews)}` : "";
    const out = await this.must("reviewer", `# Specification\n${JSON.stringify(spec)}${earlier}\n\n# Change under review\n${diff.length > DIFF_CAP ? `The diff is ${diff.length} characters and is cut here; read the changed files directly: ${git(ws.dir, "diff", "--name-only", run.base_sha, head)}\n` : ""}${diff.slice(0, DIFF_CAP)}`, Review, { cwd: ws.dir, tmp: ws.tmp });
    const blockers = out.findings.filter((f) => f.severity === "blocker");
    store.artifact(id, "review.json", JSON.stringify(out, null, 2));
    store.event(id, "review", { head, blockers: blockers.length, findings: out.findings });
    record(store, id, "", "review", head, [{ name: "review", status: blockers.length ? "failed" : "passed", ms: 0, detail: out.findings.map((f) => `${f.severity} · ${f.file}${f.line ? `:${f.line}` : ""} ${f.claim}`).join("\n") || out.summary }]);
    this.log(`  review: ${blockers.length} blocker(s), ${out.findings.length - blockers.length} other finding(s)`);
    if (!blockers.length) return "package";
    store.addFailure({ run_id: id, task_id: "review", category: "implementation_defect", signature: sha256(blockers.map((b) => b.file + b.claim).join()).slice(0, 12), summary: `Review found ${blockers.length} blocker(s): ${blockers[0]!.claim}`, evidence: JSON.stringify(blockers, null, 2) });
    if (this.run().remediations >= this.limits().remediations) {
      // Fixing has run its course. Whether these are acceptable is a person's call, and it is recorded.
      const a = store.requestApproval(id, "accept_findings", `${head.slice(0, 12)} ${blockers.map((b) => `${b.file}: ${b.claim}`).join(" | ")}`);
      if (a.status === "approved") return "package";
      throw new Halt("waiting", `The reviewer still objects after ${this.run().remediations} round(s) of fixes. Everything else passed.\n${blockers.map((b) => `- ${b.file}: ${b.claim}\n  ${b.failureScenario}`).join("\n")}\nAccept them as known problems with \`factory approve ${a.id}\`, or ask for another round with \`factory answer ${id} "..."\`.`);
    }
    return this.remediate("review", `An independent reviewer found these problems. Confirm each against the code, fix the real ones and add a test. If one is wrong, return blocked and say why.\n\n${blockers.map((b) => `- ${b.file}${b.line ? `:${b.line}` : ""} (${b.area}) ${b.claim}\n  ${b.failureScenario}`).join("\n")}`, [], blockers.map((b) => b.file)); // the fix may be in a file no task owned; protected files stay protected
  }

  private async audit(ws: Workspace, head: string): Promise<void> {
    const changed = git(ws.dir, "diff", "--name-only", this.run().base_sha, head).split("\n").some((f) => f === "package-lock.json");
    if (!changed) return record(this.store, this.id, "", "review", head, [{ name: "dependency audit", status: "skipped", ms: 0, detail: "No dependency changes." }]);
    const r = await shell("npm audit --audit-level=high", ws, { timeoutMs: 120_000, network: "full", signal: this.abort.signal });
    const ran = /vulnerabilit/i.test(r.stdout);
    record(this.store, this.id, "", "review", head, [{ name: "dependency audit", status: r.code === 0 ? "passed" : ran ? "failed" : "blocked", ms: r.ms, detail: tail(r.stdout + r.stderr, 1500) }]);
    if (r.code === 0) return;
    const a = this.store.requestApproval(this.id, "vulnerable_dependency", ran ? `npm audit reports high or critical problems at ${head.slice(0, 8)}` : `npm audit could not run at ${head.slice(0, 8)}`);
    if (a.status !== "approved") throw new Halt("waiting", `${a.detail}. Accept the risk with \`factory approve ${a.id}\`, or revise the run.`);
  }

  private async package(): Promise<"done"> {
    const run = this.run(), head = git(run.product, "rev-parse", run.branch);
    const missing = unverified(this.store, this.id, head);
    if (missing.length) throw new Halt("failed", `Cannot be marked verified: ${missing.join("; ")}`);
    this.store.setRun(this.id, { verified_sha: head });
    this.store.event(this.id, "verified", { sha: head, tree: git(run.product, "rev-parse", `${head}^{tree}`) });
    return "done";
  }
}

const asCheck = (r: ScenarioResult): CheckResult => ({ name: r.id, status: r.status, ms: r.ms, detail: `${r.title}\n${r.detail}` });

/** True when a person accepted the reviewer's remaining objections to exactly this commit. */
export const reviewAccepted = (store: Store, id: string, head: string): boolean =>
  store.approvals(id).some((a) => a.kind === "accept_findings" && a.status === "approved" && a.detail.startsWith(head.slice(0, 12)));

/**
 * The completion rule, in code: every configured check, every current scenario
 * and the review must have passed at exactly this commit. Returns what is missing.
 */
export function unverified(store: Store, id: string, head: string): string[] {
  const run = store.run(id), rows = store.checks(id).filter((c) => c.sha === head);
  const latest = (scope: string, name: string) => rows.filter((c) => c.scope === scope && c.name === name).at(-1)?.status ?? "not_run";
  const text = show(run.product, head, "factory.config.json");
  if (!text) return ["there is no factory.config.json"];
  const config = Config.parse(JSON.parse(text)), out: string[] = [];
  const want = (scope: string, name: string, skipOk = false) => { const s = latest(scope, name); if (s !== "passed" && !(skipOk && s === "skipped")) out.push(`${scope} ${name} is ${s}`); };
  for (const n of checkNames(config)) want("integration", n);
  want("integration", "architecture", true); want("integration", "red", true);
  for (const s of store.doc(id, "scenarios")!.value.scenarios) want("acceptance", s.id);
  for (const r of new Set(rows.filter((c) => c.scope === "regression").map((c) => c.name))) want("regression", r);
  if (!reviewAccepted(store, id, head)) want("review", "review");
  if (store.tasks(id).some((t) => t.status !== "merged")) out.push("a task is not merged");
  if (!store.doc(id, "spec")!.agreed) out.push("the specification is not agreed");
  return out;
}

function lessons(dir: string): string {
  const f = path.join(dir, "factory.lessons.md");
  return fs.existsSync(f) ? `\n\n# Lessons from earlier runs\n${tail(fs.readFileSync(f, "utf8"), 4000)}` : "";
}

export function planMarkdown(p: Plan): string {
  return `# Plan\n\n${p.summary}\n\n## Design\n\n${p.design}\n\n## Decisions\n\n${p.decisions.map((d) => `- **${d.decision}** ${d.why} Alternatives: ${d.alternatives}`).join("\n") || "None."}\n\n## New dependencies\n\n${p.newDependencies.map((d) => `- ${d.name}: ${d.why}`).join("\n") || "None."}\n\n## Tasks\n\n${p.tasks.map((t) => `### ${t.id} ${t.title}\n\n${t.description}\n\nRequirements: ${t.requirements.join(", ")} · After: ${t.dependsOn.join(", ") || "nothing"} · Files: ${t.files.map((f) => `\`${f}\``).join(", ")}`).join("\n\n")}\n`;
}

// ---- Release ----

/** Promotes exactly the tree that was verified. The caller has already confirmed with a person. */
export async function release(store: Store, id: string, deploy: boolean, by: string): Promise<{ released: boolean; message: string }> {
  const run = store.run(id);
  if (run.status !== "verified") throw new FactoryError(`Only a verified run can be released. ${id} is ${run.status}.`);
  const missing = unverified(store, id, run.verified_sha);
  if (missing.length || git(run.product, "rev-parse", run.branch) !== run.verified_sha) throw new FactoryError(`The evidence does not cover the branch any more: ${missing.join("; ") || "the branch moved"}. Run \`factory resume ${id}\`.`);
  const broken = store.auditChain();
  if (broken !== null) throw new FactoryError(`The audit log was altered at event ${broken}. Refusing to release.`);
  const engine = new Engine(store, id);
  const target = tryGit(run.product, "rev-parse", "--verify", `refs/heads/${run.target}`);
  if (!target) throw new FactoryError(`The branch ${run.target} no longer exists.`);
  if (git(run.product, "merge-base", target, run.verified_sha) !== target) {
    // Someone else's work landed. The verified tree is not what would ship, so verify the combination.
    const main = path.join(factoryHome(), "ws", id, "main");
    const m = mergeCommit(main, target, `Merge ${run.target} into ${run.branch}\n\nFactory-Run: ${id}`);
    if (!m.ok) { store.setRun(id, { status: "waiting", reason: `${run.target} moved and conflicts in ${m.files.join(", ")}.` }); return { released: false, message: `${run.target} moved and conflicts in ${m.files.join(", ")}. Resolve it on ${run.branch}, then \`factory resume ${id}\`.` }; }
    store.setRun(id, { stage: "accept", status: "ready", reason: `${run.target} moved. It was merged in and needs verifying again.`, base_sha: run.base_sha });
    return { released: false, message: `${run.target} moved since verification. Its changes were merged into ${run.branch}; run \`factory resume ${id}\` to verify the combination, then release again.` };
  }
  const { dir, temporary } = targetCheckout(run, id);
  let sha: string;
  try {
    const m = mergeCommit(dir, run.branch, `Release ${id}: ${store.doc(id, "spec")!.value.title}\n\nFactory-Run: ${id}`);
    if (!m.ok) throw new FactoryError("Unexpected conflict during release.");
    sha = m.sha;
    if (git(dir, "rev-parse", "HEAD^{tree}") !== git(run.product, "rev-parse", `${run.verified_sha}^{tree}`)) { git(dir, "reset", "-q", "--hard", target); throw new FactoryError("The merged tree differs from the verified one. Nothing was released."); }
  } finally { if (temporary) removeWorkspace(run.product, dir); }
  git(run.product, "tag", "-f", `factory-${id}`, sha);
  store.setRun(id, { status: "released", release_sha: sha, reason: `Merged into ${run.target} as ${sha.slice(0, 8)}.` });
  store.event(id, "released", { sha, by, deploy });
  let message = `Merged into ${run.target} as ${sha.slice(0, 8)}.`;
  const config = Config.parse(JSON.parse(show(run.product, sha, "factory.config.json")!));
  if (deploy) {
    if (!config.deploy) throw new FactoryError("Released, but not deployed: factory.config.json has no `deploy`.");
    const d = await command(run.product, config.deploy.command, sha);
    const s = d.code === 0 ? await command(run.product, config.deploy.smoke, sha) : d;
    record(store, id, "", "release", sha, [{ name: "deploy", status: d.code === 0 ? "passed" : "failed", ms: d.ms, detail: tail(d.stdout + d.stderr, 1500) }, { name: "smoke", status: d.code !== 0 ? "not_run" : s.code === 0 ? "passed" : "failed", ms: s.ms, detail: tail(s.stdout + s.stderr, 1500) }]);
    if (s.code !== 0) { const back = await rollback(store, id, "failed deployment"); return { released: false, message: `${d.code === 0 ? "The smoke test" : "Deployment"} failed, so it was rolled back. ${back}` }; }
    message += " Deployed, and the smoke test passed.";
  }
  engine.cleanup();
  writeReport(store, id);
  return { released: true, message };
}

function targetCheckout(run: Run, id: string): { dir: string; temporary: boolean } {
  const blocks = git(run.product, "worktree", "list", "--porcelain").split("\n\n");
  const dir = blocks.find((b) => b.includes(`\nbranch refs/heads/${run.target}`))?.split("\n")[0]?.slice("worktree ".length);
  if (dir) {
    if (git(dir, "status", "--porcelain", "--untracked-files=no")) throw new FactoryError(`${dir} has uncommitted changes. Commit or stash them first.`);
    return { dir, temporary: false };
  }
  const tmp = path.join(factoryHome(), "ws", id, "release");
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  git(run.product, "worktree", "add", "-q", tmp, run.target);
  return { dir: tmp, temporary: true };
}
/** Deploy commands come from the human-owned config and need the person's own credentials. */
const command = (cwd: string, cmd: string, sha: string) => exec(["/bin/sh", "-c", cmd], { cwd, policy: "trusted", env: { HOME: process.env.HOME ?? "", RELEASE_SHA: sha }, timeoutMs: 20 * 60_000 });

export async function rollback(store: Store, id: string, why: string): Promise<string> {
  const run = store.run(id);
  if (run.status !== "released") throw new FactoryError(`Only a released run can be rolled back. ${id} is ${run.status}.`);
  const { dir, temporary } = targetCheckout(run, id);
  try {
    const who = tryGit(dir, "config", "user.email") ? [] : ["-c", "user.name=Software Factory", "-c", "user.email=factory@localhost"];
    git(dir, ...who, "revert", "--no-edit", "-m", "1", run.release_sha);
  } finally { if (temporary) removeWorkspace(run.product, dir); }
  const config = Config.parse(JSON.parse(show(run.product, run.release_sha, "factory.config.json")!));
  const deployed = store.checks(id).some((c) => c.scope === "release" && c.name === "deploy");
  let message = `Reverted on ${run.target}.`;
  if (deployed && config.deploy) {
    const r = await command(run.product, config.deploy.rollback, run.release_sha);
    record(store, id, "", "release", run.release_sha, [{ name: "rollback", status: r.code === 0 ? "passed" : "failed", ms: r.ms, detail: tail(r.stdout + r.stderr, 1500) }]);
    message += r.code === 0 ? " The deployment was rolled back." : " THE DEPLOYMENT ROLLBACK FAILED. Act on it by hand now.";
  }
  store.setRun(id, { status: "rolled_back", reason: `${message} Cause: ${why}` });
  store.addFailure({ run_id: id, task_id: "release", category: "implementation_defect", signature: "rolled_back", summary: `Rolled back: ${why}`, evidence: message });
  writeReport(store, id);
  return message;
}

