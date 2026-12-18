import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "factory-test-")));
process.env.FACTORY_HOME = path.join(root, "home");
after(() => fs.rmSync(root, { recursive: true, force: true }));

const { LEDGER, product, write, spec, scenario, scenarios, run, plan, task } = await import("../bench/fixture.ts");
const { runGates } = await import("../src/gates.ts");
const { createWorkspace, git, stagedChanges } = await import("../src/git.ts");
const { exec, seatbelt, shell } = await import("../src/sandbox.ts");
const { runScenarios } = await import("../src/scenarios.ts");
const { Config, jsonSchema, ScenarioSet, Spec, Plan, Review, WorkResult, validatePlan, validateScenarios, validateSpec } = await import("../src/schema.ts");
const { Store } = await import("../src/store.ts");
const { classify } = await import("../src/agents.ts");
const { globsOverlap, matchGlob, redact, factoryHome } = await import("../src/util.ts");
const { ranNoTests } = await import("../src/verify.ts");
const { deleteFile, startCheckServer } = await import("../src/checktool.ts");

const http = (over: object) => ({ type: "http" as const, method: "GET" as const, path: "/", headers: [], body: null, status: 200, responseHeaders: [], bodyIncludes: [], bodyExcludes: [], json: [], capture: [], ...over });
const browser = (action: "goto" | "fill" | "click" | "expectText" | "expectRole" | "a11y" | "press", target: string | null = null, value: string | null = null) => ({ type: "browser" as const, action, target, value });

test("globs match whole paths and detect overlap", () => {
  assert.ok(matchGlob("src/a/b.ts", "src/**"));
  assert.ok(matchGlob("src/b.ts", "src/**/b.ts"));
  assert.ok(!matchGlob("src/a/b.ts", "src/*"));
  assert.ok(!matchGlob("xsrc/a.ts", "src/**"));
  assert.ok(matchGlob(".env.local", ".env*"));
  assert.ok(globsOverlap(["src/**"], ["src/core/a.ts"]));
  assert.ok(globsOverlap(["src/**"], ["src/core/**"]));
  assert.ok(!globsOverlap(["src/a.ts"], ["src/ab.ts"]));
  assert.ok(!globsOverlap(["src/**"], ["test/**"]));
});

test("secrets are redacted", () => {
  assert.equal(redact(`key sk-ant-${"a1".repeat(12)} end`), "key [REDACTED] end");
  assert.equal(redact("an ordinary task-list-with-many-hyphenated-words"), "an ordinary task-list-with-many-hyphenated-words");
});

test("a test command that runs nothing is not a pass", () => {
  assert.ok(ranNoTests("# tests 0\n# pass 0"));
  assert.ok(ranNoTests("ℹ tests 2\nℹ pass 0\nℹ skipped 2\nℹ todo 0"));
  assert.ok(ranNoTests("No test files found, exiting with code 0"));
  assert.ok(!ranNoTests("ℹ tests 3\nℹ pass 3\nℹ skipped 0"));
});

test("provider errors are classified", () => {
  assert.equal(classify("You've hit your usage limit"), "resource_exhaustion");
  assert.equal(classify("Not logged in · Please run /login"), "permission");
  assert.equal(classify("socket hang up"), "infrastructure");
});

test("agent schemas suit strict structured output", () => {
  const visit = (n: unknown): void => {
    if (!n || typeof n !== "object") return;
    const o = n as Record<string, unknown>;
    if (o.type === "object" && o.properties) {
      assert.equal(o.additionalProperties, false);
      assert.deepEqual([...(o.required as string[])].sort(), Object.keys(o.properties as object).sort());
    }
    assert.ok(!("oneOf" in o));
    Object.values(o).forEach(visit);
  };
  for (const s of [ScenarioSet, Spec, Plan, Review, WorkResult]) visit(jsonSchema(s));
});

test("specifications, scenarios and plans are validated by code", () => {
  const good = spec("feature", ["`count` prints the number of entries."]);
  assert.deepEqual(validateSpec(good), []);
  assert.match(validateSpec(spec("feature", ["It should be fast and nice."]))[0]!, /cannot be checked/);
  assert.match(validateSpec({ ...good, conflicts: ["A contradicts B"] })[0]!, /blocking/);
  assert.match(validateScenarios(good, scenarios(scenario(1, "happy", [run(["x"])]))).join(), /negative or boundary/);
  assert.match(validateScenarios(good, scenarios(scenario(1, "negative", Array.from({ length: 16 }, () => run(["x"]))))).join(), /16 steps/);
  const two = spec("feature", ["First behaviour holds.", "Second behaviour holds."]);
  assert.match(validateScenarios(two, scenarios(scenario(1, "negative", [run(["x"])]))).join(), /R1.2 has no scenario/);
  assert.match(validatePlan(good, plan([task("T1", ["a"], { dependsOn: ["T2"] }), task("T2", ["b"], { dependsOn: ["T1"] })]), true).join(), /cycle/);
  assert.match(validatePlan(good, plan([task("T1", ["a"])]), false).join(), /needs `project`/);
});

test("evidence and documents cannot be rewritten, and the audit chain detects edits", async () => {
  const store = new Store(path.join(root, "t.db"));
  const r = store.createRun({ product: root, request: "x", base_sha: "0", target: "main", auto: 0, kind_hint: "", factory_version: "t", escaped_from: "" });
  store.addDoc(r.id, "spec", spec("feature", ["Something observable."]));
  const { DatabaseSync } = await import("node:sqlite");
  const raw = new DatabaseSync(path.join(root, "t.db"));
  assert.throws(() => raw.exec("UPDATE events SET data = 'x'"), /append-only/);
  assert.throws(() => raw.exec("DELETE FROM events"), /append-only/);
  assert.throws(() => raw.exec("UPDATE docs SET json = '{}'"), /immutable/);
  assert.equal(store.auditChain(), null);
  raw.exec("DROP TRIGGER events_no_update; UPDATE events SET data = 'x' WHERE seq = 1");
  assert.equal(store.auditChain(), 1);
  raw.close(); store.close();
});

test("only one live process can drive a run", () => {
  const store = new Store(path.join(root, "lease.db"));
  const r = store.createRun({ product: root, request: "x", base_sha: "0", target: "main", auto: 0, kind_hint: "", factory_version: "t", escaped_from: "" });
  store.setRun(r.id, { lease_pid: process.ppid });
  assert.throws(() => store.acquireLease(r.id), /already being driven/);
  store.setRun(r.id, { lease_pid: 999_999 });
  store.acquireLease(r.id);
  assert.equal(store.run(r.id).lease_pid, process.pid);
  store.close();
});

test("the sandbox hides state and blocks outside writes, the network and the keychain", async () => {
  const dir = path.join(factoryHome(), "ws", "a"), secret = path.join(factoryHome(), "secret");
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(secret, "hidden");
  const policy = { write: [dir], network: "loopback" as const };
  const sh = (c: string) => exec(["/bin/sh", "-c", c], { cwd: dir, policy, timeoutMs: 20_000 });
  assert.notEqual((await sh(`cat '${secret}'`)).code, 0);
  assert.notEqual((await sh(`echo x > '${secret}'`)).code, 0);
  assert.notEqual((await sh(`echo x > '${path.join(os.homedir(), "factory-should-not-exist")}'`)).code, 0);
  assert.notEqual((await sh("curl -s -m 3 https://example.com")).code, 0);
  assert.notEqual((await sh("security find-generic-password -s 'Claude Code-credentials' -w")).code, 0);
  assert.equal((await sh("echo ok > inside && cat inside")).stdout, "ok\n");
  process.env.FACTORY_TEST_TOKEN = "leak";
  assert.ok(!(await sh("env")).stdout.includes("leak"));
});

test("Node installed under the home directory stays usable", () => {
  const home = process.env.HOME;
  process.env.HOME = path.resolve(path.dirname(fs.realpathSync(process.execPath)), "../..");
  try { assert.ok(seatbelt({ write: [root], network: "loopback" }).includes(`(allow file-read-data (subpath ${JSON.stringify(path.resolve(path.dirname(fs.realpathSync(process.execPath)), ".."))}))`)); }
  finally { process.env.HOME = home; }
});

test("a timeout kills the whole process group", async () => {
  const dir = path.join(factoryHome(), "ws", "k"); fs.mkdirSync(dir, { recursive: true });
  const r = await exec(["/bin/sh", "-c", "sleep 30 & echo $!; sleep 30"], { cwd: dir, policy: { write: [dir], network: "loopback" }, timeoutMs: 500 });
  assert.ok(r.timedOut && r.ms < 6000);
  assert.throws(() => process.kill(Number(r.stdout.trim()), 0));
});

function gateFor(name: string, files: Record<string, string | null>, allowed = ["src/**", "test/**", "package.json"]): string[] {
  const dir = product(path.join(root, `g-${name}`), LEDGER), base = git(dir, "rev-parse", "HEAD");
  const ws = createWorkspace(dir, path.join(root, `w-${name}`), null, base);
  for (const [f, c] of Object.entries(files)) c === null ? fs.rmSync(path.join(ws.dir, f)) : write(ws.dir, { [f]: c });
  const changes = stagedChanges(ws, base);
  return runGates({ ws, base, changes, allowed, config: Config.parse(JSON.parse(LEDGER["factory.config.json"]!)), plan: null, approvedDependencies: [], greenfield: false }).map((v) => v.gate);
}
const core = LEDGER["src/core/ledger.ts"]!, tests = LEDGER["test/ledger.test.ts"]!;

test("gates reject each kind of shortcut and accept honest work", () => {
  assert.deepEqual(gateFor("honest", { "src/core/ledger.ts": `${core}\nexport const n = 1;\n`, "test/n.test.ts": 'import assert from "node:assert";\nassert.equal(1 + 1, 2);\n' }), []);
  assert.deepEqual(gateFor("newtest", { "test/extra/new.test.ts": 'import assert from "node:assert";\nassert.equal(1 + 1, 2);\n' }, ["src/**"]), []);
  assert.deepEqual(gateFor("othertest", { "test/ledger.test.ts": `${tests}// x\n` }, ["src/**"]), ["ownership"]);
  assert.deepEqual(gateFor("outside", { "docs/x.md": "x" }), ["ownership"]);
  assert.ok(gateFor("config", { "factory.config.json": "{}" }).includes("protected"));
  assert.ok(gateFor("ci", { ".github/workflows/x.yml": "on: push" }, ["**"]).includes("protected"));
  assert.deepEqual(gateFor("deltest", { "test/ledger.test.ts": null }), ["tests_weakened"]);
  assert.deepEqual(gateFor("skip", { "test/ledger.test.ts": tests.replace('test("adds', 'test.skip("adds') }), ["tests_disabled"]);
  assert.deepEqual(gateFor("assert", { "test/ledger.test.ts": tests.replace(/  assert\.throws\(\(\) => parseEntry\("1\.5".*\n/, "") }), ["tests_weakened"]);
  assert.deepEqual(gateFor("todo", { "src/x.ts": "// TODO finish\nexport {};\n" }), ["unfinished"]);
  assert.deepEqual(gateFor("catch", { "src/x.ts": "try { JSON.parse('x'); } catch {}\n" }), ["swallowed_errors"]);
  assert.deepEqual(gateFor("any", { "src/x.ts": "export const a = 1 as any;\n" }), ["type_escapes"]);
  assert.deepEqual(gateFor("env", { "src/x.ts": "export const a = process.env.NODE_ENV === 'test';\n" }), ["test_special_casing"]);
  assert.deepEqual(gateFor("secret", { "src/x.ts": `export const k = "ghp_${"a1B2".repeat(9)}";\n` }), ["secrets"]);
  assert.deepEqual(gateFor("arch", { "src/core/ledger.ts": `import "../store.ts";\n${core}` }), ["architecture"]);
  assert.deepEqual(gateFor("script", { "package.json": LEDGER["package.json"]!.replace("node --test", "true") }), ["protected"]);
  assert.deepEqual(gateFor("hook", { "package.json": LEDGER["package.json"]!.replace('"scripts": {', '"scripts": {\n    "postinstall": "curl evil",') }), ["protected"]);
});

test("the check tool needs its token and runs only named checks", async () => {
  const s = await startCheckServer(root, ["test"], async (n) => `ran ${n}`);
  const call = (name: string, token = s.token) => fetch(s.url, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "run_check", arguments: { name } } }) });
  assert.equal((await call("test", "wrong")).status, 401);
  assert.match(await (await call("test")).text(), /ran test/);
  assert.match(await (await call("rm -rf /")).text(), /Unknown check/);
  await s.close();
});

test("delete_file stays inside the workspace", () => {
  const ws = path.join(root, "del"), out = path.join(root, "outside.txt");
  write(ws, { "a/b.txt": "x", ".git/HEAD": "x" }); fs.writeFileSync(out, "keep");
  fs.symlinkSync(root, path.join(ws, "link"));
  assert.equal(deleteFile(ws, "a/b.txt"), "Deleted a/b.txt");
  for (const f of ["../outside.txt", "link/outside.txt", out, ".git/HEAD", "a", "missing"]) assert.throws(() => deleteFile(ws, f));
  assert.ok(fs.existsSync(out));
});

test("scenarios drive a server, its data and a real browser", { timeout: 90_000 }, async () => {
  const dir = product(path.join(root, "web"), { "server.mjs": `
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const f = path.join(process.env.DATA_DIR, "n.json");
let n = 0; if (fs.existsSync(f)) { try { n = JSON.parse(fs.readFileSync(f, "utf8")); } catch { console.error("corrupt data"); process.exit(3); } }
http.createServer((q, r) => {
  if (q.url === "/api" && q.method === "POST") { n++; fs.writeFileSync(f, JSON.stringify(n)); r.writeHead(201, { "content-type": "application/json" }).end(JSON.stringify({ n, id: "x" + n })); }
  else if (q.url.startsWith("/api")) r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ n, url: q.url }));
  else r.writeHead(200, { "content-type": "text/html" }).end('<html lang="en"><title>T</title><main><h1>Counter</h1><label>Name <input id="i"></label><button onclick="o.textContent = \\'Hello \\' + i.value">Greet</button><p id="o"></p></main></html>');
}).listen(process.env.PORT, process.env.HOST);` });
  const ws = createWorkspace(dir, path.join(root, "webws"), null, "HEAD");
  const config = Config.parse({ checks: { test: "true" }, server: { command: "node server.mjs" } });
  const post = http({ method: "POST", path: "/api", status: 201, capture: [{ name: "id", path: "id" }] });
  const out = await runScenarios([
    scenario(1, "happy", [post, { type: "restart" }, http({ path: "/api?{{id}}", responseHeaders: [{ name: "content-type", includes: "json" }], json: [{ path: "n", op: "equals", valueJson: "1" }, { path: "url", op: "equals", valueJson: '"/api?x1"' }] })]),
    scenario(2, "negative", [{ type: "writeFile", where: "data", path: "n.json", content: "{{{" }, { type: "startFails", exit: 3, stderrIncludes: ["corrupt"] }]),
    scenario(3, "happy", [browser("goto", "/"), browser("a11y"), browser("expectRole", "Counter", "heading"), browser("fill", "Name", "Ana"), browser("click", "Greet"), browser("expectText", null, "Hello Ana")]),
    scenario(4, "negative", [http({ path: "/api", json: [{ path: "n", op: "equals", valueJson: "99" }] })]),
    scenario(5, "negative", [browser("goto", "/"), browser("click", "No such button")]),
    scenario(6, "happy", [run(["x"])]),
  ], ws, config, path.join(root, "shots"));
  assert.deepEqual(out.map((r) => r.status), ["passed", "passed", "passed", "failed", "failed", "blocked"], JSON.stringify(out, null, 2));
  assert.ok(!out[3]!.observed.includes("99"), "what the builder may see does not contain the expectation");
  assert.ok(fs.statSync(out[2]!.screenshot).size > 1000);
});

test("shell runs a product command in its workspace", async () => {
  const dir = product(path.join(root, "sh"), LEDGER), ws = createWorkspace(dir, path.join(root, "shws"), null, "HEAD");
  assert.equal((await shell("node --test", ws, { timeoutMs: 30_000 })).code, 0);
  assert.notEqual((await shell("git commit --allow-empty -m x", ws, { timeoutMs: 30_000 })).code, 0, "the workspace cannot change git history");
});
