import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import type { CheckServer } from "./checktool.ts";
import { exec } from "./sandbox.ts";
import { jsonSchema } from "./schema.ts";
import type { FailureCategory } from "./store.ts";
import { factoryRoot, redact, sha256, tail } from "./util.ts";

export type Provider = "claude" | "codex" | "scripted";
export type RoleName = "analyst" | "planner" | "implementer" | "scenario_author" | "reviewer" | "adjudicator" | "improver";
export interface Role {
  /** Tried in order. Independent roles prefer a different vendor from the implementer. */
  providers: { provider: "claude" | "codex"; model: string }[];
  tools: string[];
  writes: boolean;
  duty: string;
}

const C = (model: string) => ({ provider: "claude" as const, model });
const X = { provider: "codex" as const, model: process.env.FACTORY_CODEX_MODEL ?? "gpt-6.2-sol" };
const READ = ["Read", "Glob", "Grep"];

/** Twelve responsibilities, five working contexts. The rest is ordinary code; see docs/architecture.md. */
export const ROLES: Record<RoleName, Role> = {
  analyst: { providers: [C("opus")], tools: READ, writes: false, duty: "Product Analyst" },
  planner: { providers: [C("opus")], tools: READ, writes: false, duty: "Architect + Planner" },
  implementer: { providers: [C("sonnet")], tools: ["Read", "Edit", "Write", "Glob", "Grep"], writes: true, duty: "Implementation Agent + developer tests" },
  scenario_author: { providers: [X, C("opus")], tools: [], writes: false, duty: "Independent Evaluator (acceptance Test Engineer)" },
  reviewer: { providers: [X, C("opus")], tools: READ, writes: false, duty: "Code Reviewer + Security Reviewer" },
  adjudicator: { providers: [X, C("opus")], tools: [], writes: false, duty: "Evaluation disputes" },
  improver: { providers: [C("opus")], tools: [], writes: false, duty: "Maintenance Agent" },
};
export const ESCALATED_IMPLEMENTER = "opus";

export interface AgentRequest<T> {
  role: RoleName; prompt: string; schema: z.ZodType<T>; cwd: string; tmp: string;
  model?: string; checks?: CheckServer; timeoutMs: number; signal?: AbortSignal; live?: string; meta?: Record<string, unknown>;
}
export interface Usage { input: number; output: number; cached: number; costUsd: number; turns: number; toolCalls: number }
export type AgentReply<T> = { provider: Provider; model: string; usage: Usage; transcript: string } & (
  | { ok: true; output: T }
  | { ok: false; category: FailureCategory; message: string });

const NONE: Usage = { input: 0, output: 0, cached: 0, costUsd: 0, turns: 0, toolCalls: 0 };

export function promptFor(role: RoleName): { text: string; version: string } {
  const text = fs.readFileSync(path.join(factoryRoot, "prompts", `${role}.md`), "utf8");
  return { text, version: sha256(text).slice(0, 10) };
}

export function findCodex(): string | null {
  const candidates = [process.env.FACTORY_CODEX_BIN, "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex", "/Applications/Codex.app/Contents/Resources/codex"];
  return candidates.find((c): c is string => !!c && fs.existsSync(c)) ?? null;
}

export function candidates(role: RoleName, model?: string): { provider: Provider; model: string }[] {
  if (process.env.FACTORY_SCRIPTED_AGENTS) return [{ provider: "scripted", model: "scripted" }];
  return ROLES[role].providers.filter((p) => p.provider !== "codex" || (!process.env.FACTORY_NO_CODEX && findCodex())).map((p) => (model && p.provider === "claude" ? { ...p, model } : p));
}

export function classify(message: string): FailureCategory {
  if (/usage limit|rate.?limit|hit your .*limit|quota|\b429\b|overloaded|\b529\b|credit balance/i.test(message)) return "resource_exhaustion";
  if (/not logged in|log ?in|unauthorized|\b401\b|oauth|authentication|invalid api key/i.test(message)) return "permission";
  return "infrastructure";
}

export async function invoke<T>(req: AgentRequest<T>, who: { provider: Provider; model: string }): Promise<AgentReply<T>> {
  const reply = who.provider === "claude" ? await claude(req, who.model) : who.provider === "codex" ? await codex(req, who.model) : await scripted(req);
  if (!reply.ok) return reply;
  const parsed = req.schema.safeParse(reply.output);
  if (parsed.success) return { ...reply, output: parsed.data };
  return { ...reply, ok: false, category: "evaluation", message: `The agent's output did not match its schema: ${z.prettifyError(parsed.error)}` };
}

async function claude<T>(req: AgentRequest<T>, model: string): Promise<AgentReply<T>> {
  const role = ROLES[req.role];
  const mcp = path.join(req.tmp, "mcp.json");
  fs.writeFileSync(mcp, JSON.stringify({ mcpServers: req.checks ? { factory: { type: "http", url: req.checks.url, headers: { Authorization: `Bearer ${req.checks.token}` } } } : {} }), { mode: 0o600 });
  // `//` makes a permission path absolute. dontAsk denies everything not listed;
  // Glob and Grep stay unlisted because a bare rule would allow them outside cwd.
  const scope = `/${req.cwd}/**`;
  const allow = [
    ...(role.tools.length ? [`Read(${scope})`] : []),
    ...(role.writes ? [`Edit(${scope})`] : []),
    ...(req.checks ? ["mcp__factory__run_check", "mcp__factory__delete_file"] : []),
  ];
  const argv = [
    "claude", "-p", "--model", model, "--output-format", "stream-json", "--verbose", "--json-schema", JSON.stringify(jsonSchema(req.schema)),
    "--system-prompt", promptFor(req.role).text, "--tools", role.tools.join(","), "--permission-mode", "dontAsk",
    "--setting-sources", "", "--strict-mcp-config", "--mcp-config", mcp, "--no-session-persistence", "--disable-slash-commands",
    ...(allow.length ? ["--allowedTools", ...allow] : []),
  ];
  const env: Record<string, string> = { HOME: os.homedir(), TMPDIR: req.tmp, CLAUDE_CODE_TMPDIR: req.tmp, DISABLE_AUTOUPDATER: "1", MCP_TOOL_TIMEOUT: "900000" };
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN && process.env.GITHUB_ACTIONS) env.CLAUDE_CODE_OAUTH_TOKEN = process.env.CLAUDE_CODE_OAUTH_TOKEN;
  const r = await exec(argv, { cwd: req.cwd, policy: { write: role.writes ? [req.cwd, req.tmp] : [req.tmp], read: [req.cwd], network: "full", claudeLogin: true }, env, input: req.prompt, timeoutMs: req.timeoutMs, signal: req.signal, tee: req.live });
  const base = { provider: "claude" as const, model, transcript: redact(r.stdout + r.stderr), usage: NONE };
  if (r.aborted) return { ...base, ok: false, category: "interrupted", message: "Cancelled." };
  if (r.timedOut) return { ...base, ok: false, category: "resource_exhaustion", message: `Timed out after ${Math.round(req.timeoutMs / 60000)} minutes.` };
  let out: Record<string, unknown> | null = null, toolCalls = 0;
  for (const line of r.stdout.split("\n")) {
    let e: Record<string, unknown>;
    try { e = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
    if (e.type === "result") out = e;
    if (e.type === "assistant") toolCalls += ((e.message as { content?: { type: string }[] }).content ?? []).filter((c) => c.type === "tool_use").length;
  }
  if (!out) { const m = tail(r.stderr || r.stdout || `claude exited ${r.code}`, 800); return { ...base, ok: false, category: classify(m), message: m }; }
  const u = (out.usage ?? {}) as Record<string, number>;
  const usage: Usage = { input: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), output: u.output_tokens ?? 0, cached: u.cache_read_input_tokens ?? 0, costUsd: Number(out.total_cost_usd ?? 0), turns: Number(out.num_turns ?? 0), toolCalls };
  // API failures arrive as subtype "success" with is_error true, so check all three.
  if (out.subtype !== "success" || out.is_error || out.structured_output === undefined) {
    const m = tail(String(out.result ?? JSON.stringify(out.errors ?? out.subtype)), 800);
    return { ...base, usage, ok: false, category: out.is_error ? classify(m) : "evaluation", message: m };
  }
  return { ...base, usage, ok: true, output: out.structured_output as T };
}

async function codex<T>(req: AgentRequest<T>, model: string): Promise<AgentReply<T>> {
  const schemaFile = path.join(req.tmp, "schema.json");
  const last = path.join(req.tmp, "last.json");
  fs.writeFileSync(schemaFile, JSON.stringify(jsonSchema(req.schema)));
  fs.rmSync(last, { force: true });
  const argv = [findCodex()!, "exec", "--json", "--output-schema", schemaFile, "-o", last, "--sandbox", "read-only", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--ignore-rules", "-m", model, "-C", req.cwd, "-"];
  // Codex applies its own read-only, no-network sandbox; macOS does not allow nesting ours around it.
  const r = await exec(argv, { cwd: req.cwd, policy: "trusted", env: { HOME: os.homedir(), TMPDIR: req.tmp }, input: `${promptFor(req.role).text}\n\n---\n\n${req.prompt}`, timeoutMs: req.timeoutMs, signal: req.signal, tee: req.live });
  const usage = { ...NONE };
  let error = "";
  for (const line of r.stdout.split("\n")) {
    let e: { type?: string; message?: string; item?: { type?: string }; error?: { message?: string }; usage?: Record<string, number> };
    try { e = JSON.parse(line); } catch { continue; }
    if (e.type === "turn.completed" && e.usage) {
      usage.cached += e.usage.cached_input_tokens ?? 0;
      usage.input += (e.usage.input_tokens ?? 0) - (e.usage.cached_input_tokens ?? 0);
      usage.output += e.usage.output_tokens ?? 0;
      usage.turns++;
    }
    if (e.type === "item.completed" && !["agent_message", "reasoning"].includes(e.item?.type ?? "")) usage.toolCalls++;
    if (e.type === "turn.failed" || e.type === "error") error = e.error?.message ?? e.message ?? "Codex failed.";
  }
  const base = { provider: "codex" as const, model, usage, transcript: redact(r.stdout + r.stderr) };
  if (r.aborted) return { ...base, ok: false, category: "interrupted", message: "Cancelled." };
  if (r.timedOut) return { ...base, ok: false, category: "resource_exhaustion", message: `Timed out after ${Math.round(req.timeoutMs / 60000)} minutes.` };
  if (r.code !== 0 || !fs.existsSync(last)) { const m = tail(error || r.stderr || `codex exited ${r.code}`, 800); return { ...base, ok: false, category: classify(m), message: m }; }
  try { return { ...base, ok: true, output: JSON.parse(fs.readFileSync(last, "utf8")) as T }; }
  catch { return { ...base, ok: false, category: "evaluation", message: "Codex did not return JSON." }; }
}

/** Deterministic stand-in for tests and fault injection. Always recorded as provider "scripted". */
async function scripted<T>(req: AgentRequest<T>): Promise<AgentReply<T>> {
  const mod = (await import(pathToFileURL(process.env.FACTORY_SCRIPTED_AGENTS!).href)) as { default: (r: AgentRequest<T>) => Promise<unknown> };
  const base = { provider: "scripted" as const, model: "scripted", usage: { ...NONE, turns: 1 }, transcript: "" };
  try { return { ...base, ok: true, output: (await mod.default(req)) as T }; }
  catch (e) { const m = String((e as Error).message); return { ...base, ok: false, category: classify(m), message: m }; }
}
