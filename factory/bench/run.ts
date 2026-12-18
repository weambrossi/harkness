import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Engine } from "../src/engine.ts";
import { git } from "../src/git.ts";
import { factoryVersion } from "../src/policy.ts";
import { cost } from "../src/report.ts";
import { Store } from "../src/store.ts";
import { factoryRoot } from "../src/util.ts";
import { CASES } from "./cases.ts";
import { product } from "./fixture.ts";
import { LIVE } from "./live.ts";

export interface Outcome { id: string; title: string; expected: string; ok: boolean; checks: { what: string; ok: boolean }[]; seconds: number; calls: number; costUsd: number; attempts: number; error: string }

export async function bench(ids: string[], live: boolean, say: (s: string) => void): Promise<number> {
  const list = (live ? LIVE : CASES).filter((c) => !ids.length || ids.includes(c.id));
  if (!list.length) { say(`No such benchmark. Choose from ${(live ? LIVE : CASES).map((c) => c.id).join(", ")}.`); return 1; }
  const saved = { home: process.env.FACTORY_HOME, scripted: process.env.FACTORY_SCRIPTED_AGENTS };
  const results: Outcome[] = [];
  for (const c of list) {
    const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), `factory-${c.id}-`));
    process.env.FACTORY_HOME = path.join(root, "home");
    if (live) delete process.env.FACTORY_SCRIPTED_AGENTS;
    else { process.env.FACTORY_SCRIPTED_AGENTS = path.join(factoryRoot, "bench", "scripted.ts"); process.env.FACTORY_BENCH_CASE = c.id; }
    const dir = product(path.join(root, "product"), c.files), store = new Store(), t0 = Date.now();
    const checks: Outcome["checks"] = [];
    const drive = (id: string) => new Engine(store, id, live ? say : undefined).drive();
    let error = "";
    say(`${c.id} ${c.title}`);
    try {
      await c.play({
        store, dir, resume: drive,
        start: (request = "Benchmark request") => drive(store.createRun({ product: dir, request, base_sha: git(dir, "rev-parse", "HEAD"), target: "main", auto: 1, kind_hint: "", factory_version: factoryVersion(), escaped_from: "" }).id),
        expect: (ok, what) => { checks.push({ what, ok }); say(`  ${ok ? "ok  " : "FAIL"} ${what}`); },
      });
    } catch (e) { error = (e as Error).stack ?? String(e); say(`  ERROR ${error}`); }
    const broken = store.auditChain();
    checks.push({ what: "the audit log is intact", ok: broken === null });
    const calls = store.calls();
    const ok = !error && checks.every((x) => x.ok);
    results.push({ id: c.id, title: c.title, expected: c.expected, ok, checks, seconds: Math.round((Date.now() - t0) / 100) / 10, calls: calls.length, costUsd: Math.round(cost(calls) * 100) / 100, attempts: store.runs().reduce((n, r) => n + store.tasks(r.id).reduce((m, t) => m + t.attempts, 0), 0), error });
    store.close();
    if (live) { const keep = path.join(factoryRoot, "bench", "results", "live", c.id); fs.rmSync(keep, { recursive: true, force: true }); const runs = path.join(process.env.FACTORY_HOME, "runs"); for (const r of fs.existsSync(runs) ? fs.readdirSync(runs) : []) { fs.mkdirSync(keep, { recursive: true }); for (const f of ["report.md", "spec.md"]) if (fs.existsSync(path.join(runs, r, f))) fs.copyFileSync(path.join(runs, r, f), path.join(keep, f)); } }
    if (ok) fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); else say(`  Kept for inspection: ${root}`);
  }
  for (const [k, v] of [["FACTORY_HOME", saved.home], ["FACTORY_SCRIPTED_AGENTS", saved.scripted]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  delete process.env.FACTORY_BENCH_CASE;
  const failed = results.filter((r) => !r.ok);
  say(`\n${results.length - failed.length}/${results.length} benchmarks behaved as expected${failed.length ? `. Failed: ${failed.map((f) => f.id).join(", ")}` : ""}.`);
  const file = path.join(factoryRoot, "bench", "results", live ? "live.json" : "scripted.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (live) {
    const old = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as { history: object[] }) : { history: [] };
    fs.writeFileSync(file, `${JSON.stringify({ history: [...old.history, { version: factoryVersion(), date: new Date().toISOString(), results }] }, null, 2)}\n`);
  } else if (!ids.length) fs.writeFileSync(file, `${JSON.stringify({ version: factoryVersion(), results: results.map(({ seconds: _s, ...r }) => r) }, null, 2)}\n`);
  return failed.length ? 1 : 0;
}
