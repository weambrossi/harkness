import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import type { Plan, ScenarioSet, Spec, Task } from "./schema.ts";
import { canonical, factoryHome, FactoryError, newId, now, redact, sha256 } from "./util.ts";

export const STAGES = ["specify", "scenarios", "plan", "build", "accept", "review", "package"] as const;
export type Stage = (typeof STAGES)[number];
export type RunStatus = "ready" | "running" | "waiting" | "paused" | "failed" | "verified" | "released" | "rolled_back" | "cancelled";
export type CheckStatus = "passed" | "failed" | "blocked" | "skipped" | "not_run";
export type FailureCategory =
  | "implementation_defect" | "incorrect_assumption" | "spec_ambiguity" | "infrastructure" | "dependency" | "environment"
  | "evaluation" | "permission" | "resource_exhaustion" | "integration_conflict" | "gate_violation" | "interrupted";

export interface Run {
  id: string; product: string; request: string; stage: Stage; status: RunStatus; reason: string; kind_hint: string;
  base_sha: string; target: string; branch: string; auto: number; remediations: number; factory_version: string;
  created: string; updated: string; verified_sha: string; release_sha: string; cancel: number; lease_pid: number | null; escaped_from: string;
}
export interface TaskRow { run_id: string; id: string; task: Task; status: "pending" | "running" | "merged" | "failed" | "blocked"; attempts: number; base_sha: string; commit_sha: string; feedback: string; origin: string }
export interface CheckRow { id: number; run_id: string; task_id: string; scope: string; name: string; status: CheckStatus; sha: string; ms: number; detail: string; artifact: string; created: string }
export interface CallRow { id: string; run_id: string; task_id: string; role: string; provider: string; model: string; status: string; started: string; ms: number; input_tokens: number; output_tokens: number; cached_tokens: number; cost_usd: number; turns: number; tool_calls: number; error_category: string; error: string; artifact: string; prompt_version: string }
export interface FailureRow { id: number; run_id: string; task_id: string; category: FailureCategory; signature: string; summary: string; evidence: string; created: string; resolved: number }
export interface ApprovalRow { id: string; run_id: string; kind: string; detail: string; status: "pending" | "approved" | "rejected"; created: string; decided: string }
type Docs = { spec: Spec; plan: Plan; scenarios: ScenarioSet };

const SCHEMA = `
PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA synchronous = FULL;
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY, product TEXT NOT NULL, request TEXT NOT NULL, stage TEXT NOT NULL, status TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
  kind_hint TEXT NOT NULL DEFAULT '', base_sha TEXT NOT NULL, target TEXT NOT NULL, branch TEXT NOT NULL, auto INTEGER NOT NULL DEFAULT 0,
  remediations INTEGER NOT NULL DEFAULT 0, factory_version TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL,
  verified_sha TEXT NOT NULL DEFAULT '', release_sha TEXT NOT NULL DEFAULT '', cancel INTEGER NOT NULL DEFAULT 0, lease_pid INTEGER, escaped_from TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS docs (run_id TEXT, kind TEXT, version INTEGER, json TEXT NOT NULL, sha TEXT NOT NULL, agreed INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL, PRIMARY KEY (run_id, kind, version));
CREATE TABLE IF NOT EXISTS tasks (run_id TEXT, id TEXT, json TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, base_sha TEXT NOT NULL DEFAULT '', commit_sha TEXT NOT NULL DEFAULT '', feedback TEXT NOT NULL DEFAULT '', origin TEXT NOT NULL DEFAULT 'plan', PRIMARY KEY (run_id, id));
CREATE TABLE IF NOT EXISTS checks (id INTEGER PRIMARY KEY, run_id TEXT, task_id TEXT, scope TEXT, name TEXT, status TEXT, sha TEXT, ms INTEGER, detail TEXT, artifact TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS calls (id TEXT PRIMARY KEY, run_id TEXT, task_id TEXT, role TEXT, provider TEXT, model TEXT, status TEXT, started TEXT, ms INTEGER DEFAULT 0, input_tokens INTEGER DEFAULT 0, output_tokens INTEGER DEFAULT 0, cached_tokens INTEGER DEFAULT 0, cost_usd REAL DEFAULT 0, turns INTEGER DEFAULT 0, tool_calls INTEGER DEFAULT 0, error_category TEXT DEFAULT '', error TEXT DEFAULT '', artifact TEXT DEFAULT '', prompt_version TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS failures (id INTEGER PRIMARY KEY, run_id TEXT, task_id TEXT, category TEXT, signature TEXT, summary TEXT, evidence TEXT, created TEXT, resolved INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS approvals (id TEXT PRIMARY KEY, run_id TEXT, kind TEXT, detail TEXT, status TEXT, created TEXT, decided TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY, run_id TEXT, ts TEXT, type TEXT, data TEXT, prev TEXT, hash TEXT);
CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'the audit log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT, 'the audit log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS docs_no_edit BEFORE UPDATE OF json, sha ON docs BEGIN SELECT RAISE(ABORT, 'documents are immutable; add a new version'); END;
CREATE TRIGGER IF NOT EXISTS checks_no_edit BEFORE UPDATE ON checks BEGIN SELECT RAISE(ABORT, 'evidence is immutable'); END;
`;

/** The factory's only durable state. Agents cannot read or write it. */
export class Store {
  private db: DatabaseSync;
  constructor(file = path.join(factoryHome(), "factory.db")) {
    this.db = new DatabaseSync(file);
    this.db.exec(SCHEMA);
  }
  close(): void { this.db.close(); }
  private tx<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try { const r = fn(); this.db.exec("COMMIT"); return r; } catch (e) { this.db.exec("ROLLBACK"); throw e; }
  }

  createRun(r: Pick<Run, "product" | "request" | "base_sha" | "target" | "auto" | "kind_hint" | "factory_version" | "escaped_from">): Run {
    const id = newId("r");
    this.db.prepare("INSERT INTO runs (id,product,request,stage,status,base_sha,target,branch,auto,kind_hint,factory_version,escaped_from,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(id, r.product, r.request, "specify", "ready", r.base_sha, r.target, `factory/${id}`, r.auto, r.kind_hint, r.factory_version, r.escaped_from, now(), now());
    this.event(id, "run.created", { request: r.request, base: r.base_sha });
    return this.run(id);
  }
  run(id: string): Run {
    const row = this.db.prepare("SELECT * FROM runs WHERE id = ?").get(id);
    if (!row) throw new FactoryError(`No run called ${id}. \`factory status\` lists them.`);
    return row as unknown as Run;
  }
  runs(product?: string): Run[] {
    const rows = product ? this.db.prepare("SELECT * FROM runs WHERE product = ? ORDER BY created DESC, rowid DESC").all(product) : this.db.prepare("SELECT * FROM runs ORDER BY created DESC, rowid DESC").all();
    return rows as unknown as Run[];
  }
  setRun(id: string, patch: Partial<Omit<Run, "id" | "created">>): void {
    const keys = Object.keys(patch) as (keyof typeof patch)[];
    this.db.prepare(`UPDATE runs SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated = ? WHERE id = ?`).run(...keys.map((k) => (patch[k] ?? null) as string | number | null), now(), id);
    if (patch.status || patch.stage) this.event(id, "run.state", { stage: patch.stage, status: patch.status, reason: patch.reason });
  }

  /** One process drives a run at a time. A dead holder's lease is taken over. */
  acquireLease(id: string): void {
    this.tx(() => {
      const held = this.run(id).lease_pid;
      if (held && held !== process.pid && alive(held)) throw new FactoryError(`Run ${id} is already being driven by process ${held}.`);
      this.db.prepare("UPDATE runs SET lease_pid = ? WHERE id = ?").run(process.pid, id);
    });
  }
  releaseLease(id: string): void { this.db.prepare("UPDATE runs SET lease_pid = NULL WHERE id = ? AND lease_pid = ?").run(id, process.pid); }

  addDoc<K extends keyof Docs>(run: string, kind: K, value: Docs[K]): number {
    const version = (this.docVersion(run, kind) ?? 0) + 1;
    const json = canonical(value);
    this.db.prepare("INSERT INTO docs (run_id,kind,version,json,sha,created) VALUES (?,?,?,?,?,?)").run(run, kind, version, json, sha256(json), now());
    this.event(run, `${kind}.version`, { version, sha: sha256(json) });
    return version;
  }
  docVersion(run: string, kind: keyof Docs): number | null {
    return (this.db.prepare("SELECT MAX(version) v FROM docs WHERE run_id = ? AND kind = ?").get(run, kind)?.v as number | null) ?? null;
  }
  doc<K extends keyof Docs>(run: string, kind: K): { value: Docs[K]; version: number; sha: string; agreed: boolean } | null {
    const row = this.db.prepare("SELECT * FROM docs WHERE run_id = ? AND kind = ? ORDER BY version DESC LIMIT 1").get(run, kind);
    if (!row) return null;
    if (sha256(row.json as string) !== row.sha) throw new FactoryError(`The stored ${kind} for ${run} does not match its hash. Refusing to continue.`);
    return { value: JSON.parse(row.json as string) as Docs[K], version: row.version as number, sha: row.sha as string, agreed: row.agreed === 1 };
  }
  agree(run: string, kind: keyof Docs, by: string): void {
    const d = this.doc(run, kind);
    if (!d || d.agreed) return;
    this.db.prepare("UPDATE docs SET agreed = 1 WHERE run_id = ? AND kind = ? AND version = ?").run(run, kind, d.version);
    this.event(run, `${kind}.agreed`, { version: d.version, sha: d.sha, by });
  }

  addTasks(run: string, tasks: Task[], origin: string): void {
    for (const t of tasks) this.db.prepare("INSERT OR IGNORE INTO tasks (run_id,id,json,status,origin) VALUES (?,?,?,'pending',?)").run(run, t.id, JSON.stringify(t), origin);
  }
  clearTasks(run: string): void { this.db.prepare("DELETE FROM tasks WHERE run_id = ?").run(run); }
  tasks(run: string): TaskRow[] {
    return this.db.prepare("SELECT * FROM tasks WHERE run_id = ? ORDER BY rowid").all(run).map((r) => ({ ...r, task: JSON.parse(r.json as string) as Task }) as unknown as TaskRow);
  }
  setTask(run: string, id: string, patch: Partial<Pick<TaskRow, "status" | "attempts" | "base_sha" | "commit_sha" | "feedback">>): void {
    const keys = Object.keys(patch) as (keyof typeof patch)[];
    this.db.prepare(`UPDATE tasks SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE run_id = ? AND id = ?`).run(...keys.map((k) => patch[k] as string | number), run, id);
    if (patch.status) this.event(run, "task.state", { task: id, status: patch.status, attempts: patch.attempts });
  }

  addCheck(c: Omit<CheckRow, "id" | "created">): void {
    this.db.prepare("INSERT INTO checks (run_id,task_id,scope,name,status,sha,ms,detail,artifact,created) VALUES (?,?,?,?,?,?,?,?,?,?)").run(c.run_id, c.task_id, c.scope, c.name, c.status, c.sha, c.ms, redact(c.detail), c.artifact, now());
  }
  checks(run: string): CheckRow[] { return this.db.prepare("SELECT * FROM checks WHERE run_id = ? ORDER BY id").all(run) as unknown as CheckRow[]; }

  startCall(c: Pick<CallRow, "run_id" | "task_id" | "role" | "provider" | "model" | "prompt_version">): string {
    const id = newId("c");
    this.db.prepare("INSERT INTO calls (id,run_id,task_id,role,provider,model,status,started,prompt_version) VALUES (?,?,?,?,?,?,'running',?,?)").run(id, c.run_id, c.task_id, c.role, c.provider, c.model, now(), c.prompt_version);
    return id;
  }
  endCall(id: string, p: Partial<CallRow>): void {
    const keys = Object.keys(p) as (keyof CallRow)[];
    this.db.prepare(`UPDATE calls SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((k) => p[k] as string | number), id);
  }
  calls(run?: string): CallRow[] {
    return (run ? this.db.prepare("SELECT * FROM calls WHERE run_id = ? ORDER BY rowid").all(run) : this.db.prepare("SELECT * FROM calls ORDER BY rowid").all()) as unknown as CallRow[];
  }

  addFailure(f: Pick<FailureRow, "run_id" | "task_id" | "category" | "signature" | "summary" | "evidence">): number {
    const r = this.db.prepare("INSERT INTO failures (run_id,task_id,category,signature,summary,evidence,created) VALUES (?,?,?,?,?,?,?)").run(f.run_id, f.task_id, f.category, f.signature, redact(f.summary), redact(f.evidence), now());
    this.event(f.run_id, "failure", { task: f.task_id, category: f.category, summary: redact(f.summary) });
    return Number(r.lastInsertRowid);
  }
  failures(run?: string): FailureRow[] {
    return (run ? this.db.prepare("SELECT * FROM failures WHERE run_id = ? ORDER BY id").all(run) : this.db.prepare("SELECT * FROM failures ORDER BY id").all()) as unknown as FailureRow[];
  }
  resolveFailures(run: string, task: string): void { this.db.prepare("UPDATE failures SET resolved = 1 WHERE run_id = ? AND task_id = ?").run(run, task); }

  requestApproval(run: string, kind: string, detail: string): ApprovalRow {
    const same = this.approvals(run).find((a) => a.kind === kind && a.detail === detail);
    if (same) return same;
    const id = newId("a");
    this.db.prepare("INSERT INTO approvals (id,run_id,kind,detail,status,created) VALUES (?,?,?,?,'pending',?)").run(id, run, kind, detail, now());
    this.event(run, "approval.requested", { id, kind, detail });
    return this.approvals(run).find((a) => a.id === id)!;
  }
  approvals(run: string): ApprovalRow[] { return this.db.prepare("SELECT * FROM approvals WHERE run_id = ? ORDER BY rowid").all(run) as unknown as ApprovalRow[]; }
  decide(id: string, status: "approved" | "rejected", by: string): ApprovalRow {
    const row = this.db.prepare("SELECT * FROM approvals WHERE id = ?").get(id) as unknown as ApprovalRow | undefined;
    if (!row) throw new FactoryError(`No approval called ${id}.`);
    if (row.status !== "pending") throw new FactoryError(`${id} was already ${row.status}.`);
    this.db.prepare("UPDATE approvals SET status = ?, decided = ? WHERE id = ?").run(status, now(), id);
    this.event(row.run_id, "approval.decided", { id, status, by });
    return { ...row, status };
  }

  event(run: string, type: string, data: unknown): void {
    this.db.exec("SAVEPOINT ev");
    const prev = (this.db.prepare("SELECT hash FROM events ORDER BY seq DESC LIMIT 1").get()?.hash as string | undefined) ?? "";
    const ts = now();
    const json = redact(JSON.stringify(data));
    this.db.prepare("INSERT INTO events (run_id,ts,type,data,prev,hash) VALUES (?,?,?,?,?,?)").run(run, ts, type, json, prev, sha256([prev, run, ts, type, json].join("\n")));
    this.db.exec("RELEASE ev");
  }
  events(run: string): { seq: number; ts: string; type: string; data: string }[] {
    return this.db.prepare("SELECT seq,ts,type,data FROM events WHERE run_id = ? ORDER BY seq").all(run) as never;
  }
  /** Returns the first broken sequence number, or null when the chain is intact. */
  auditChain(): number | null {
    let prev = "";
    for (const e of this.db.prepare("SELECT * FROM events ORDER BY seq").all()) {
      if (e.prev !== prev || e.hash !== sha256([prev, e.run_id, e.ts, e.type, e.data].join("\n"))) return e.seq as number;
      prev = e.hash as string;
    }
    return null;
  }

  runDir(run: string): string {
    const d = path.join(factoryHome(), "runs", run);
    fs.mkdirSync(d, { recursive: true });
    return d;
  }
  artifact(run: string, name: string, content: string | Buffer): string {
    const file = path.join(this.runDir(run), name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === "string" ? redact(content) : content);
    return file;
  }
}

export function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
}
