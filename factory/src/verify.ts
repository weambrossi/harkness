import fs from "node:fs";
import path from "node:path";
import { architecture } from "./gates.ts";
import { shell, type Workspace } from "./sandbox.ts";
import { Config, type CheckName } from "./schema.ts";
import type { CheckStatus, Store } from "./store.ts";
import { FactoryError, tail } from "./util.ts";

export interface CheckResult { name: string; status: CheckStatus; ms: number; detail: string }
const ORDER: CheckName[] = ["format", "lint", "typecheck", "test", "build"];

export function loadConfig(dir: string): Config | null {
  const file = path.join(dir, "factory.config.json");
  if (!fs.existsSync(file)) return null;
  const r = Config.safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
  if (!r.success) throw new FactoryError(`factory.config.json is invalid: ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  return r.data;
}

export const checkNames = (config: Config): CheckName[] => ORDER.filter((n) => config.checks[n]);

/** A test command that exits 0 without running a test has proved nothing. */
export function ranNoTests(output: string): boolean {
  const plain = output.replace(/\x1b\[[0-9;]*m/g, "");
  if (/no test(?: file)?s? found|no tests ran|collected 0 items/i.test(plain)) return true;
  const node = /^[#ℹ] tests (\d+)/m.exec(plain);
  if (node) {
    const skipped = Number(/^[#ℹ] skipped (\d+)/m.exec(plain)?.[1] ?? 0) + Number(/^[#ℹ] todo (\d+)/m.exec(plain)?.[1] ?? 0);
    return Number(node[1]) - skipped <= 0;
  }
  return false;
}

export async function runCheck(name: CheckName, ws: Workspace, config: Config, signal?: AbortSignal): Promise<CheckResult> {
  const command = config.checks[name];
  if (!command) return { name, status: "skipped", ms: 0, detail: "Not configured for this product." };
  const r = await shell(command, ws, { timeoutMs: config.limits.checkTimeoutMin * 60_000, signal });
  const output = `${r.stdout}\n${r.stderr}`.trim();
  if (r.aborted) return { name, status: "not_run", ms: r.ms, detail: "Cancelled." };
  if (r.timedOut) return { name, status: "failed", ms: r.ms, detail: `Timed out.\n${tail(output)}` };
  if (r.code === 127) return { name, status: "blocked", ms: r.ms, detail: `The command was not found: ${command}\n${tail(output, 500)}` };
  if (r.code !== 0) return { name, status: "failed", ms: r.ms, detail: `$ ${command}\nexit ${r.code}\n${tail(output)}` };
  if (name === "test" && ranNoTests(output)) return { name, status: "not_run", ms: r.ms, detail: "The test command passed but ran no tests." };
  return { name, status: "passed", ms: r.ms, detail: tail(output, 1200) };
}

/** Runs every configured check, even after a failure, so one attempt sees every problem. */
export async function runChecks(ws: Workspace, config: Config, signal?: AbortSignal): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const name of checkNames(config)) results.push(await runCheck(name, ws, config, signal));
  const broken = architecture(ws.dir, config);
  results.push({ name: "architecture", ms: 0, status: !config.architecture.length ? "skipped" : broken.length ? "failed" : "passed", detail: broken.map((v) => `${v.file}: ${v.detail}`).join("\n") || (config.architecture.length ? `${config.architecture.length} rule(s) hold.` : "No rules configured.") });
  return results;
}

export async function setup(ws: Workspace, config: Config, signal?: AbortSignal): Promise<CheckResult> {
  if (!config.setup) return { name: "setup", status: "skipped", ms: 0, detail: "No setup command." };
  let last: CheckResult = { name: "setup", status: "not_run", ms: 0, detail: "" };
  for (let i = 0; i < 2; i++) {
    const r = await shell(config.setup, ws, { timeoutMs: 15 * 60_000, network: "full", signal });
    last = { name: "setup", status: r.code === 0 ? "passed" : "failed", ms: r.ms, detail: tail(`$ ${config.setup}\n${r.stdout}\n${r.stderr}`, 2000) };
    if (r.code === 0 || r.aborted) break;
  }
  return last;
}

export const bad = (r: { status: CheckStatus }): boolean => r.status !== "passed" && r.status !== "skipped";

export function record(store: Store, run: string, task: string, scope: string, sha: string, results: CheckResult[]): void {
  for (const r of results) store.addCheck({ run_id: run, task_id: task, scope, name: r.name, status: r.status, sha, ms: Math.round(r.ms), detail: r.detail, artifact: "" });
}
