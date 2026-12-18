import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { parseArgs } from "node:util";
import { z } from "zod";
import { candidates, findCodex, invoke, type RoleName } from "./agents.ts";
import { findChrome } from "./browser.ts";
import { docsCheck } from "./docs.ts";
import { Engine, planMarkdown, release, rollback } from "./engine.ts";
import { git, show, tryGit, createWorkspace, removeWorkspace } from "./git.ts";
import { improve } from "./improve.ts";
import { factoryVersion, policyCommand } from "./policy.ts";
import { cost, diffStat, metrics, nextAction, readReport, reportPath, specMarkdown } from "./report.ts";
import { exec } from "./sandbox.ts";
import { runScenarios } from "./scenarios.ts";
import { Store, type Run } from "./store.ts";
import { factoryHome, FactoryError } from "./util.ts";
import { bad, loadConfig, runChecks, setup } from "./verify.ts";

const HELP = `factory: describe software, get it built and independently checked

  Build
    init [dir]                 Make a folder a factory product (detects its checks)
    new "<request>"            Turn a request into a specification to review
    answer <run> "<text>"      Answer a question, or guide a stuck run
    revise <run> "<text>"      Change the specification; later work starts over
    plan [run]                 Accept the specification; write hidden scenarios and a plan
    run [run]                  Accept the plan; build, verify and review it
    resume [run]               Continue after an interruption or a fix
    cancel [run]               Stop a run and remove its workspaces
  Look
    status                     Every run and what it needs from you
    inspect <run> [spec|plan|tasks|failures|events|diff|calls|live]
    report [run]               Full evidence, traceability and cost (no run: effectiveness measures)
  Decide
    approve | reject <id>      Answer an approval request
    retire <run> <old-run/S1> "<why>"   Drop an outdated regression scenario
    release [run] [--deploy]   Merge the verified commit, optionally deploy it
    rollback <run> "<why>"     Undo a release
  Maintain
    verify [dir] [--clean]     Run a product's checks and its released scenarios
    improve                    Find recurring failures and propose fixes
    learn "<lesson>"           Add a lesson future agents in this product will read
    doctor [--live]            Check tools, sign-ins and the sandbox
    bench [ids] [--live]       Run the benchmark suite
    policy [--accept]          Check that the rules were not changed without a passing benchmark

  Options for new: --auto (accept spec and plan without asking), --bug, --feature, --refactor, --escaped <run>
  --yes skips a confirmation you have already given.`;

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { auto: { type: "boolean" }, bug: { type: "boolean" }, feature: { type: "boolean" }, refactor: { type: "boolean" }, escaped: { type: "string" }, deploy: { type: "boolean" }, yes: { type: "boolean", short: "y" }, live: { type: "boolean" }, clean: { type: "boolean" }, accept: { type: "boolean" }, json: { type: "boolean" }, help: { type: "boolean", short: "h" } },
});
const [command = "help", ...args] = positionals;
const say = (s: string): void => console.log(s);
const productDir = (dir = "."): string => { const top = tryGit(path.resolve(dir), "rev-parse", "--show-toplevel"); if (!top) throw new FactoryError("This folder is not a git repository. Run `factory init` first."); return fs.realpathSync(top); };

async function confirm(question: string): Promise<void> {
  if (flags.yes) return;
  if (!process.stdin.isTTY) throw new FactoryError(`${question}\nThis needs a person. Run it in a terminal, or add --yes.`);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const a = await rl.question(`${question} [y/N] `);
  rl.close();
  if (!/^y(es)?$/i.test(a.trim())) throw new FactoryError("Nothing was changed.");
}

function pick(store: Store, id?: string): Run {
  if (id) return store.run(id);
  const here = tryGit(process.cwd(), "rev-parse", "--show-toplevel");
  const runs = (here ? store.runs(fs.realpathSync(here)) : store.runs()).filter((r) => !["cancelled", "released", "rolled_back"].includes(r.status));
  if (!runs[0]) throw new FactoryError("There is no active run here. Name one, or start with `factory new`.");
  if (runs.length > 1) say(`Using the newest run, ${runs[0].id}.`);
  return runs[0];
}

function summary(store: Store, r: Run): string {
  const tasks = store.tasks(r.id), calls = store.calls(r.id);
  const title = store.doc(r.id, "spec")?.value.title ?? r.request.slice(0, 60);
  const next = nextAction(r);
  return `${r.id}  ${r.status.replace("_", " ").toUpperCase()}  ${title}\n    ${r.stage}${tasks.length ? ` · ${tasks.filter((t) => t.status === "merged").length}/${tasks.length} tasks` : ""} · ${calls.length} agent calls · $${cost(calls).toFixed(2)} est.\n    ${r.reason.split("\n").join("\n    ") || "Working."}${next && !r.reason.includes(next.split(" ")[1]!) ? `\n    Next: ${next}` : ""}`;
}

/** What the agents running right now have done so far. */
function live(store: Store, r: Run): string {
  const running = store.calls(r.id).filter((c) => c.status === "running");
  if (!running.length) return "No agent is running.";
  return running.map((c) => {
    const f = path.join(store.runDir(r.id), "agents", `${c.id}-${c.role}.live.jsonl`);
    const steps = (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "").split("\n").flatMap((line): string[] => {
      type Part = { type: string; text?: string; name?: string; input?: Record<string, unknown> };
      let e: { type?: string; message?: { content?: Part[] }; item?: { type?: string; text?: string; command?: string } };
      try { e = JSON.parse(line); } catch { return []; }
      if (e.type === "assistant") return (e.message?.content ?? []).flatMap((p) => (p.type === "text" && p.text ? [p.text.slice(0, 200)] : p.type === "tool_use" ? [`${p.name} ${String(p.input?.file_path ?? p.input?.name ?? p.input?.pattern ?? "")}`] : []));
      if (e.type === "item.completed" && e.item) return [(e.item.text ?? e.item.command ?? e.item.type ?? "").slice(0, 200)];
      return [];
    });
    return `${c.role} ${c.task_id} · ${c.provider} ${c.model} · ${Math.round((Date.now() - Date.parse(c.started)) / 1000)}s\n${steps.slice(-12).map((s) => `  ${s}`).join("\n") || "  No output yet."}`;
  }).join("\n\n");
}

async function drive(store: Store, id: string): Promise<void> {
  const r = await new Engine(store, id, say).drive();
  say(`\n${summary(store, r)}`);
  if (["verified", "failed"].includes(r.status)) say(`    Report: ${reportPath(store, id)}`);
  if (r.status === "failed") process.exitCode = 1;
  if (r.status === "waiting" || r.status === "paused") process.exitCode = 3;
}

function initProduct(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
  if (!tryGit(dir, "rev-parse", "--show-toplevel")) { git(dir, "init", "-q", "-b", "main"); }
  const root = productDir(dir);
  if (!tryGit(root, "rev-parse", "HEAD")) {
    if (git(root, "status", "--porcelain")) throw new FactoryError("This repository has files but no commits. Commit them first.");
    const who = tryGit(root, "config", "user.email") ? [] : ["-c", "user.name=Software Factory", "-c", "user.email=factory@localhost"];
    git(root, ...who, "commit", "-q", "--allow-empty", "-m", "Start the repository");
    say(`Ready: ${root}\nNext: factory new "<what you want to build>"`);
    return;
  }
  const file = path.join(root, "factory.config.json");
  if (fs.existsSync(file)) { loadConfig(root); say("factory.config.json is already there and valid."); return; }
  const pkgFile = path.join(root, "package.json");
  if (!git(root, "ls-files")) { say('Empty repository. Next: factory new "<what you want to build>"'); return; }
  const scripts = fs.existsSync(pkgFile) ? ((JSON.parse(fs.readFileSync(pkgFile, "utf8")) as { scripts?: Record<string, string> }).scripts ?? {}) : {};
  const has = (n: string) => (scripts[n] ? `npm run ${n}` : null);
  const config = {
    setup: fs.existsSync(path.join(root, "package-lock.json")) ? "npm ci --no-audit --no-fund" : null,
    checks: { format: has("format:check"), lint: has("lint"), typecheck: has("typecheck"), test: scripts.test ? "npm test" : "echo 'set checks.test in factory.config.json' && exit 1", build: has("build") },
    cli: null, server: scripts.start ? { prepare: has("build"), command: "npm start", readyPath: "/" } : null, architecture: [], protected: [],
  };
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  say(`Wrote ${file}. Check the commands, commit it, then run \`factory verify\`.`);
}

async function verifyProduct(store: Store, dir: string): Promise<void> {
  const root = productDir(dir), id = `verify-${Date.now().toString(36)}`;
  const sha = git(root, "rev-parse", "HEAD");
  if (git(root, "status", "--porcelain", "--untracked-files=no")) say("Note: uncommitted changes are not part of this. It verifies HEAD.");
  const wsPath = path.join(factoryHome(), "ws", id, "main");
  const ws = createWorkspace(root, wsPath, null, sha);
  try {
    const config = loadConfig(ws.dir);
    if (!config) throw new FactoryError("HEAD has no factory.config.json. Run `factory init`, then commit it.");
    const results = [await setup(ws, config)];
    if (!bad(results[0]!)) results.push(...(await runChecks(ws, config)));
    for (const r of store.runs(root).filter((x) => x.status === "released")) {
      const list = store.doc(r.id, "scenarios")!.value.scenarios;
      results.push(...(await runScenarios(list, ws, config, path.join(factoryHome(), "runs", id))).map((s) => ({ name: `${r.id}/${s.id} ${s.title}`, status: s.status, ms: s.ms, detail: s.detail })));
    }
    for (const r of results) say(`${r.status.replace("_", " ").toUpperCase().padEnd(8)} ${r.name}  ${(r.ms / 1000).toFixed(1)}s${bad(r) ? `\n${r.detail}` : ""}`);
    if (results.some(bad)) process.exitCode = 1;
  } finally { removeWorkspace(root, wsPath); fs.rmSync(path.dirname(wsPath), { recursive: true, force: true }); }
}

async function doctor(): Promise<void> {
  let ok = true;
  const line = (good: boolean, name: string, detail: string, required = true) => { say(`${good ? "ok     " : required ? "MISSING" : "note   "} ${name}: ${detail}`); if (!good && required) ok = false; };
  const version = (bin: string, ...a: string[]) => { try { return execFileSync(bin, a, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n")[0]!; } catch { return null; } };
  const [maj = 0, min = 0] = process.versions.node.split(".").map(Number);
  line(maj > 23 || (maj === 23 && min >= 6), "Node", process.versions.node);
  line(!!version("git", "--version"), "git", version("git", "--version") ?? "not found");
  const claude = version("claude", "--version");
  line(!!claude, "Claude Code", claude ?? "not found");
  try {
    const s = JSON.parse(execFileSync("claude", ["auth", "status"], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: process.env.HOME, USER: process.env.USER } as unknown as NodeJS.ProcessEnv })) as { loggedIn: boolean; subscriptionType?: string };
    line(s.loggedIn, "Claude sign-in", s.subscriptionType ? `${s.subscriptionType} plan` : "signed in");
  } catch { line(!!process.env.CLAUDE_CODE_OAUTH_TOKEN, "Claude sign-in", process.env.CLAUDE_CODE_OAUTH_TOKEN ? "CI token" : "run `claude` and sign in"); }
  const codex = findCodex();
  let login: string | null = null;
  if (codex) try { login = execFileSync("/bin/sh", ["-c", '"$0" login status 2>&1', codex], { encoding: "utf8" }).trim(); } catch { login = null; }
  line(!!login, "Codex", codex ? `${version(codex, "--version")}; ${login ?? "not signed in"}` : "not found, so Claude in a separate context does the independent work", false);
  line(!!findChrome(), "Chrome", findChrome() ?? "not found; browser scenarios would be blocked", false);
  const probe = path.join(factoryHome(), "doctor"); fs.mkdirSync(probe, { recursive: true });
  const hidden = path.join(factoryHome(), "doctor-hidden.txt"); fs.writeFileSync(hidden, "hidden");
  const sb = await exec(["/bin/sh", "-c", `cat "${hidden}" 2>/dev/null && echo LEAK; echo x > "${hidden}" 2>/dev/null && echo WROTE; curl -s -m 3 https://example.com >/dev/null && echo NET; echo done`], { cwd: probe, policy: { write: [probe], network: "loopback" }, timeoutMs: 20_000 }).catch((e: Error) => ({ stdout: e.message }));
  line(sb.stdout.trim() === "done", "Sandbox", sb.stdout.trim() === "done" ? "hides factory state, blocks outside writes and the network" : sb.stdout.trim());
  fs.rmSync(hidden, { force: true });
  if (flags.live) {
    const schema = z.object({ word: z.string() });
    for (const role of ["implementer", "reviewer"] satisfies RoleName[]) for (const who of candidates(role)) {
      const r = await invoke({ role, prompt: "This is a connection test, not a real task. Return the word ready.", schema, cwd: probe, tmp: probe, timeoutMs: 120_000 }, who);
      line(r.ok, `${who.provider} ${who.model}`, r.ok ? "answered" : r.message.slice(0, 200), role === "implementer");
    }
  }
  fs.rmSync(probe, { recursive: true, force: true });
  if (!ok) process.exitCode = 1;
}

async function main(): Promise<void> {
  if (flags.help || command === "help") return say(HELP);
  if (command === "init") return initProduct(path.resolve(args[0] ?? "."));
  if (command === "doctor") return doctor();
  if (command === "docs-check") { const p = docsCheck(); p.forEach((x) => say(x)); say(p.length ? `${p.length} problem(s).` : "Docs match the code."); if (p.length) process.exitCode = 1; return; }
  if (command === "policy") { process.exitCode = policyCommand(!!flags.accept, say); return; }
  if (command === "bench") { const { bench } = await import("../bench/run.ts"); process.exitCode = await bench(args, !!flags.live, say); return; }
  const store = new Store();
  const need = (v: string | undefined, what: string): string => { if (!v?.trim()) throw new FactoryError(`Missing ${what}. See \`factory help\`.`); return v; };
  const by = flags.yes ? "person, with --yes" : "person";
  switch (command) {
    case "new": {
      const root = productDir(), request = need(args.join(" "), "the request");
      const target = tryGit(root, "symbolic-ref", "--short", "HEAD");
      if (!target) throw new FactoryError("Check out a branch first; the factory needs to know where to release.");
      const files = git(root, "ls-files").split("\n").filter((f) => f && !/^(README|LICENSE|\.git)/i.test(f));
      if (files.length && !show(root, "HEAD", "factory.config.json")) throw new FactoryError("This product has no committed factory.config.json. Run `factory init`, check it, and commit it.");
      const kind = flags.bug ? "bug" : flags.refactor ? "refactor" : flags.feature ? "feature" : "";
      const run = store.createRun({ product: root, request, base_sha: git(root, "rev-parse", "HEAD"), target, auto: flags.auto ? 1 : 0, kind_hint: kind, factory_version: factoryVersion(), escaped_from: flags.escaped ?? "" });
      say(`Run ${run.id}`);
      await drive(store, run.id);
      const spec = store.doc(run.id, "spec");
      if (spec && !flags.auto) say(`\n${specMarkdown(spec.value)}`);
      return;
    }
    case "plan": case "run": {
      const r = pick(store, args[0]);
      if (r.status === "waiting" && store.doc(r.id, "spec")?.value.blockingQuestions.length && r.stage === "specify") throw new FactoryError(r.reason);
      if (!store.doc(r.id, "spec")) throw new FactoryError("There is no specification yet. `factory resume` continues the run.");
      if (command === "run" && !store.doc(r.id, "plan")) throw new FactoryError(`Accept the specification first: factory plan ${r.id}`);
      store.agree(r.id, "spec", by);
      if (command === "run") store.agree(r.id, "plan", by);
      await drive(store, r.id);
      const plan = store.doc(r.id, "plan");
      if (command === "plan" && plan && !plan.agreed) say(`\n${planMarkdown(plan.value)}`);
      return;
    }
    case "resume": return drive(store, pick(store, args[0]).id);
    case "answer": {
      const r = store.run(need(args[0], "the run id")), text = need(args.slice(1).join(" "), "your answer");
      store.event(r.id, "human.note", { text });
      for (const t of store.tasks(r.id)) if (t.status === "blocked" || t.status === "failed") store.setTask(r.id, t.id, { status: "pending", attempts: 0 });
      if (r.status === "failed" || r.stage === "review") store.setRun(r.id, { remediations: 0 });
      return drive(store, r.id);
    }
    case "revise": {
      const r = store.run(need(args[0], "the run id"));
      if (["released", "rolled_back", "cancelled"].includes(r.status)) throw new FactoryError(`Run ${r.id} is ${r.status}. Start a new one.`);
      store.event(r.id, "human.note", { text: need(args.slice(1).join(" "), "what to change") });
      new Engine(store, r.id).cleanup();
      tryGit(r.product, "branch", "-D", r.branch);
      store.clearTasks(r.id);
      store.setRun(r.id, { stage: "specify", remediations: 0, verified_sha: "" });
      await drive(store, r.id);
      return say(`\n${specMarkdown(store.doc(r.id, "spec")!.value)}`);
    }
    case "cancel": {
      const r = pick(store, args[0]);
      await confirm(`Cancel ${r.id} and delete its workspaces? Its branch and evidence stay.`);
      store.setRun(r.id, { cancel: 1 });
      if (r.status === "running" && r.lease_pid) { try { process.kill(r.lease_pid, 0); return say("Asked the running process to stop. It finishes within a few seconds."); } catch { /* it already died, so clean up here */ } }
      store.setRun(r.id, { status: "cancelled", reason: "Cancelled." });
      new Engine(store, r.id).cleanup();
      return say(`Cancelled ${r.id}.`);
    }
    case "status": {
      const runs = store.runs();
      if (flags.json) return say(JSON.stringify(runs, null, 2));
      if (!runs.length) return say('No runs yet. Start with `factory init`, then `factory new "..."`.');
      for (const r of runs.slice(0, 15)) say(`${summary(store, r)}${store.approvals(r.id).filter((a) => a.status === "pending").map((a) => `\n    Needs approval ${a.id}: ${a.detail}`).join("")}\n`);
      return;
    }
    case "inspect": {
      const r = pick(store, args[0]), what = args[1] ?? "summary";
      const out = what === "spec" ? store.doc(r.id, "spec") && specMarkdown(store.doc(r.id, "spec")!.value)
        : what === "plan" ? store.doc(r.id, "plan") && planMarkdown(store.doc(r.id, "plan")!.value)
        : what === "tasks" ? store.tasks(r.id).map((t) => `${t.id} ${t.status} · ${t.attempts} attempt(s) · ${t.task.title}${t.feedback ? `\n${t.feedback}` : ""}`).join("\n")
        : what === "failures" ? store.failures(r.id).map((f) => `#${f.id} ${f.category} ${f.task_id} ${f.summary}\n${f.evidence}\n`).join("\n") || "None."
        : what === "events" ? store.events(r.id).map((e) => `${e.seq} ${e.ts} ${e.type} ${e.data}`).join("\n")
        : what === "calls" ? store.calls(r.id).map((c) => `${c.id} ${c.role} ${c.provider}/${c.model} ${c.status} ${Math.round(c.ms / 1000)}s $${c.cost_usd.toFixed(2)} ${c.artifact}`).join("\n")
        : what === "live" ? live(store, r)
        : what === "diff" ? diffStat(r) : summary(store, r);
      return say(out || "Nothing recorded yet.");
    }
    case "report": {
      if (!args[0]) { const m = metrics(store); if (flags.json) return say(JSON.stringify(m, null, 2)); for (const [k, v] of Object.entries(m)) say(`${k}: ${v}`); return; }
      return say(readReport(store, args[0]));
    }
    case "approve": case "reject": {
      const id = need(args[0], "the approval id");
      const pending = store.runs().flatMap((r) => store.approvals(r.id)).find((a) => a.id === id);
      if (!pending) throw new FactoryError(`No approval called ${id}.`);
      await confirm(`${command === "approve" ? "Approve" : "Reject"}: ${pending.kind.replace(/_/g, " ")}: ${pending.detail}?`);
      const a = store.decide(id, command === "approve" ? "approved" : "rejected", by);
      return say(`${a.status}. Continue with \`factory resume ${a.run_id}\`.`);
    }
    case "retire": {
      const r = store.run(need(args[0], "the run id")), which = need(args[1], "old-run/S1");
      const [old, sid] = which.split("/");
      if (!store.doc(store.run(old ?? "").id, "scenarios")?.value.scenarios.some((s) => s.id === sid)) throw new FactoryError(`${which} does not exist.`);
      await confirm(`Stop checking ${which} from ${r.id} on?`);
      store.decide(store.requestApproval(r.id, "retire_scenario", `${which} ${need(args.slice(2).join(" "), "the reason")}`).id, "approved", by);
      return say(`Retired. Continue with \`factory resume ${r.id}\`.`);
    }
    case "release": {
      const r = pick(store, args[0]);
      await confirm(`Merge ${r.id} (${r.verified_sha.slice(0, 8)}) into ${r.target} of ${r.product}${flags.deploy ? " and DEPLOY it" : ""}?`);
      const out = await release(store, r.id, !!flags.deploy, by);
      if (!out.released) process.exitCode = 1;
      return say(out.message);
    }
    case "rollback": {
      const r = store.run(need(args[0], "the run id")), why = need(args.slice(1).join(" "), "the reason");
      await confirm(`Revert ${r.release_sha.slice(0, 8)} on ${r.target}?`);
      return say(await rollback(store, r.id, why));
    }
    case "ci-export": {
      // Public artifacts: the report and the change, never transcripts or hidden scenarios.
      const r = store.runs()[0], out = path.resolve(need(args[0], "the output folder"));
      if (!r) return say("No run was started.");
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(path.join(out, "report.md"), readReport(store, r.id).slice(0, 60_000));
      if (r.status === "verified") {
        git(r.product, "bundle", "create", path.join(out, "change.bundle"), r.branch, `^${r.base_sha}`);
        fs.writeFileSync(path.join(out, "title"), store.doc(r.id, "spec")!.value.title.replace(/\s+/g, " "));
        fs.writeFileSync(path.join(out, "run"), r.id);
      }
      return say(`### ${r.status}\n\n${r.reason}\n`);
    }
    case "verify": return verifyProduct(store, args[0] ?? ".");
    case "improve": return improve(store, say);
    case "learn": {
      const f = path.join(productDir(), "factory.lessons.md"), text = need(args.join(" "), "the lesson");
      if (!fs.existsSync(f)) fs.writeFileSync(f, "# Lessons for agents working here\n\n");
      fs.appendFileSync(f, `- ${text}\n`);
      return say(`Added to ${f}. Commit it to use it in new runs.`);
    }
    case "audit": { const b = store.auditChain(); say(b === null ? "The audit log is intact." : `The audit log is broken at event ${b}.`); if (b !== null) process.exitCode = 1; return; }
    default: throw new FactoryError(`Unknown command "${command}". See \`factory help\`.`);
  }
}

main().catch((e: Error) => { console.error(e instanceof FactoryError ? e.message : e.stack); process.exitCode = 1; });
