import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import type { ChildProcess } from "node:child_process";
import { Browser, findChrome } from "./browser.ts";
import { exec, productEnv, productPolicy, shell, start, stop, type Workspace } from "./sandbox.ts";
import type { Config, Scenario, Step } from "./schema.ts";
import type { CheckStatus } from "./store.ts";
import { redact, sleep, tail } from "./util.ts";

export interface ScenarioResult { id: string; title: string; criteria: string[]; status: CheckStatus; ms: number; detail: string; observed: string; screenshot: string }

/** `observed` may be shown to the implementer. `message` reveals the expectation, so it may not. */
class Mismatch extends Error {
  observed: string;
  constructor(message: string, observed = "") { super(message); this.observed = observed; }
}
class Blocked extends Error {}

const freePort = (): Promise<number> => new Promise((r) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address() as net.AddressInfo; s.close(() => r(port)); }); });

export function getPath(value: unknown, p: string): unknown {
  return p === "" ? value : p.split(".").reduce<unknown>((v, k) => (v !== null && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), value);
}
const equal = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const [ka, kb] = [Object.keys(a), Object.keys(b)];
  return ka.length === kb.length && ka.every((k) => equal((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
};

function assertJson(text: string, asserts: Extract<Step, { type: "run" }>["json"], fill: (s: string) => string): void {
  if (!asserts.length) return;
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw new Mismatch("Expected JSON.", `The output is not JSON: ${tail(text, 400)}`); }
  for (const a of asserts) {
    const got = getPath(body, fill(a.path));
    const want: unknown = a.valueJson === null ? undefined : JSON.parse(fill(a.valueJson));
    const ok = a.op === "exists" ? got !== undefined : a.op === "absent" ? got === undefined
      : a.op === "length" ? (Array.isArray(got) || typeof got === "string") && got.length === want
      : a.op === "matches" ? new RegExp(String(want)).test(String(got)) : equal(got, want);
    if (!ok) throw new Mismatch(`JSON at "${a.path}" should satisfy ${a.op} ${a.valueJson ?? ""}; got ${tail(JSON.stringify(got) ?? "undefined", 300)}`);
  }
}

/**
 * Drives the product through its public interface only. The product runs in the
 * sandbox and cannot read scenarios; expectations never leave this process.
 */
export async function runScenario(s: Scenario, ws: Workspace, config: Config, shots: string, signal?: AbortSignal): Promise<ScenarioResult> {
  const t0 = Date.now();
  const dir = fs.mkdtempSync(path.join(ws.tmp, "sc-"));
  const data = path.join(dir, "data"), cwd = path.join(dir, "cwd");
  fs.mkdirSync(data); fs.mkdirSync(cwd);
  const vars = new Map<string, string>();
  const fill = (t: string): string => t.replace(/\{\{(\w+)\}\}/g, (m, k: string) => vars.get(k) ?? m);
  let server: ChildProcess | null = null, browser: Browser | null = null, log = "", screenshot = "", at = 0;
  let port = 0;
  const boot = async () => {
    if (!config.server) throw new Blocked("The product has no server entry point in factory.config.json.");
    port ||= await freePort();
    server = start(["/bin/sh", "-c", config.server.command], { cwd: ws.dir, policy: productPolicy(ws), env: productEnv(ws, { PORT: String(port), HOST: "127.0.0.1", DATA_DIR: data }) });
    server.stdout!.on("data", (d) => (log += String(d))); server.stderr!.on("data", (d) => (log += String(d))); server.stdin!.end();
    const child = server;
    const end = Date.now() + config.server.readyTimeoutSec * 1000;
    for (;;) {
      if (child.exitCode !== null) throw new Mismatch(`The server exited with code ${child.exitCode} at startup.`, `The server exited with code ${child.exitCode} at startup.\n${tail(log, 800)}`);
      try { await fetch(`http://127.0.0.1:${port}${config.server.readyPath}`, { signal: AbortSignal.timeout(2000) }); return; } catch { /* not listening yet */ }
      if (Date.now() > end) throw new Mismatch(`The server did not listen on PORT within ${config.server.readyTimeoutSec}s.`, `The server never listened on PORT.\n${tail(log, 800)}`);
      await sleep(100);
    }
  };
  const result = (status: CheckStatus, detail: string, observed = ""): ScenarioResult => ({ id: s.id, title: s.title, criteria: s.criteria, status, ms: Date.now() - t0, detail: redact(detail), observed: redact(observed), screenshot });
  try {
    for (const step of s.steps) {
      at++;
      if (signal?.aborted) return result("not_run", "Cancelled.");
      if (step.type === "writeFile") {
        const f = path.join(step.where === "data" ? data : cwd, step.path); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, fill(step.content));
      } else if (step.type === "readFile") {
        const f = path.join(step.where === "data" ? data : cwd, step.path);
        if (!fs.existsSync(f)) throw new Mismatch(`Expected the file ${step.path} to exist.`);
        includes(fs.readFileSync(f, "utf8"), step.includes, step.excludes, step.path, fill);
      } else if (step.type === "run") {
        if (!config.cli) throw new Blocked("The product has no cli entry point in factory.config.json.");
        // The command runs in a scratch directory, so its script path must be absolute.
        const argv = config.cli.split(/\s+/).map((a) => (fs.existsSync(path.join(ws.dir, a)) ? path.join(ws.dir, a) : a));
        const r = await exec([...argv, ...step.args.map(fill)], { cwd, policy: productPolicy(ws), env: productEnv(ws, { DATA_DIR: data }), input: step.stdin === null ? "" : fill(step.stdin), timeoutMs: 60_000, signal });
        const seen = `$ ${[config.cli, ...step.args].join(" ")}\nexit ${r.code}\nstdout: ${tail(r.stdout, 600)}\nstderr: ${tail(r.stderr, 400)}`;
        if (r.timedOut) throw new Mismatch(`The command did not finish within 60 seconds.`, `It did not finish within 60 seconds.\n${seen}`);
        if (step.exit === null ? r.code === 0 : r.code !== step.exit) throw new Mismatch(`Expected ${step.exit === null ? "a nonzero exit code" : `exit code ${step.exit}`}.`, seen);
        try {
          includes(r.stdout, step.stdoutIncludes, step.stdoutExcludes, "stdout", fill);
          includes(r.stderr, step.stderrIncludes, [], "stderr", fill);
          for (const p of step.stdoutMatches) if (!new RegExp(fill(p), "m").test(r.stdout)) throw new Mismatch(`stdout should match /${p}/.`);
          assertJson(r.stdout, step.json, fill);
        } catch (e) { throw new Mismatch((e as Error).message, seen); }
      } else if (step.type === "startFails") {
        if (!config.server) throw new Blocked("The product has no server entry point in factory.config.json.");
        const r = await exec(["/bin/sh", "-c", config.server.command], { cwd: ws.dir, policy: productPolicy(ws), env: productEnv(ws, { PORT: String(await freePort()), HOST: "127.0.0.1", DATA_DIR: data }), timeoutMs: 15_000, signal });
        const seen = r.timedOut ? "The server kept running." : `The server exited with code ${r.code}.\nstderr: ${tail(r.stderr, 600)}`;
        if (r.timedOut || (step.exit === null ? r.code === 0 : r.code !== step.exit)) throw new Mismatch(`Startup should fail with ${step.exit ?? "a nonzero code"}.`, seen);
        try { includes(r.stderr, step.stderrIncludes, [], "stderr", fill); } catch (e) { throw new Mismatch((e as Error).message, seen); }
      } else if (step.type === "restart") {
        if (server) { await stop(server); server = null; }
        await boot();
      } else {
        if (!server) await boot();
        if (step.type === "http") {
          const r = await fetch(`http://127.0.0.1:${port}${fill(step.path)}`, {
            method: step.method, redirect: "manual", signal: AbortSignal.timeout(30_000),
            headers: Object.fromEntries(step.headers.map((h) => [h.name, fill(h.value)])), body: step.method === "GET" ? undefined : step.body === null ? undefined : fill(step.body),
          }).catch((e) => { throw new Mismatch(`${step.method} ${step.path} got no response.`, `${step.method} ${step.path} got no response: ${String(e)}\n${tail(log, 500)}`); });
          const text = await r.text();
          const seen = `${step.method} ${fill(step.path)}\n${r.status} ${tail(text, 600)}`;
          if (r.status !== step.status) throw new Mismatch(`Expected status ${step.status}.`, seen);
          for (const h of step.responseHeaders) if (!(r.headers.get(h.name) ?? "").toLowerCase().includes(h.includes.toLowerCase())) throw new Mismatch(`The ${h.name} header should include ${h.includes}.`, `${seen}\n${h.name}: ${r.headers.get(h.name)}`);
          try { includes(text, step.bodyIncludes, step.bodyExcludes, "body", fill); assertJson(text, step.json, fill); } catch (e) { throw new Mismatch((e as Error).message, seen); }
          for (const c of step.capture) {
            const v = getPath(JSON.parse(text), c.path);
            if (v === undefined) throw new Mismatch(`The response has no "${c.path}".`, seen);
            vars.set(c.name, typeof v === "string" ? v : JSON.stringify(v));
          }
        } else {
          if (!findChrome()) throw new Blocked("Chrome is not installed, so browser scenarios cannot run.");
          browser ??= await Browser.open(`http://127.0.0.1:${port}`, path.join(dir, "chrome"));
          try { await browser.act(step.action, step.target === null ? null : fill(step.target), step.value === null ? null : fill(step.value)); }
          catch (e) { throw new Mismatch(`Browser step "${step.action} ${step.target ?? ""} ${step.value ?? ""}": ${(e as Error).message}`, `After ${step.action.startsWith("expect") ? "the steps" : `"${step.action} ${step.target ?? ""}"`}, ${step.action.startsWith("expect") ? `the page shows: ${(await browser.text().catch(() => "")).slice(0, 800)}` : (e as Error).message}`); }
        }
      }
    }
    if (browser?.errors.length) throw new Mismatch(`The page threw an uncaught error.`, `The page threw an uncaught error: ${browser.errors[0]}`);
    if (browser) { screenshot = path.join(shots, `${s.id}.png`); await browser.screenshot(screenshot); }
    return result("passed", `${s.steps.length} step(s) passed.`);
  } catch (e) {
    if (browser) { screenshot = path.join(shots, `${s.id}-failed.png`); await browser.screenshot(screenshot).catch(() => { screenshot = ""; }); }
    if (e instanceof Mismatch) return result("failed", `Step ${at}: ${e.message}\n${e.observed}`, e.observed);
    return result("blocked", `Step ${at}: ${(e as Error).message}`);
  } finally {
    await browser?.close();
    if (server) await stop(server);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

function includes(text: string, yes: string[], no: string[], where: string, fill: (s: string) => string): void {
  for (const w of yes) if (!text.includes(fill(w))) throw new Mismatch(`${where} should contain ${JSON.stringify(fill(w))}.`);
  for (const w of no) if (text.includes(fill(w))) throw new Mismatch(`${where} should not contain ${JSON.stringify(fill(w))}.`);
}

export async function runScenarios(list: Scenario[], ws: Workspace, config: Config, shots: string, signal?: AbortSignal): Promise<ScenarioResult[]> {
  if (config.server?.prepare && list.some((s) => s.steps.some((x) => x.type !== "run" && x.type !== "readFile" && x.type !== "writeFile"))) {
    const r = await shell(config.server.prepare, ws, { timeoutMs: config.limits.checkTimeoutMin * 60_000, signal });
    if (r.code !== 0) return list.map((s) => ({ id: s.id, title: s.title, criteria: s.criteria, status: "failed", ms: 0, detail: `The server's prepare step failed.\n${tail(r.stdout + r.stderr, 1200)}`, observed: tail(r.stdout + r.stderr, 1200), screenshot: "" }));
  }
  const out: ScenarioResult[] = [];
  const queue = [...list];
  await Promise.all(Array.from({ length: Math.min(config.server?.exclusive ? 1 : 3, list.length) }, async () => { for (let s = queue.shift(); s; s = queue.shift()) out.push(await runScenario(s, ws, config, shots, signal)); }));
  return out.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
}
