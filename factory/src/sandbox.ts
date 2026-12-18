import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { factoryHome, FactoryError, redact } from "./util.ts";

export interface Policy {
  /** Directories the process may write (and read). */
  write: string[];
  /** Extra readable paths under otherwise hidden directories. */
  read?: string[];
  network: "loopback" | "full";
  /** Only the Claude CLI itself needs its login; nothing an agent wrote ever gets this. */
  claudeLogin?: boolean;
}
export interface ExecOptions {
  cwd: string;
  policy: Policy | "trusted";
  env?: Record<string, string>;
  timeoutMs: number;
  input?: string;
  signal?: AbortSignal;
  /** Append output here as it arrives, so a running agent can be watched. */
  tee?: string;
}
export interface ExecResult { code: number | null; stdout: string; stderr: string; timedOut: boolean; aborted: boolean; ms: number }

const real = (p: string): string => {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
};
const q = (p: string): string => JSON.stringify(real(p));

/**
 * Seatbelt profile. Later rules win, so the order is: hide, then reveal.
 * The user's home and the factory's own state (holdout scenarios, audit log)
 * are unreadable except for the paths a policy names.
 */
export function seatbelt(policy: Policy): string {
  const home = os.homedir();
  const lines = ["(version 1)", "(allow default)", "(deny file-write*)", `(deny file-read-data (subpath ${q(home)}) (subpath ${q(factoryHome())}))`];
  // nvm and GitHub runners install Node under the home directory.
  const node = path.resolve(path.dirname(real(process.execPath)), "..");
  const reveal = [...policy.write, ...(policy.read ?? []), ...(node !== home && node.startsWith(`${home}/`) ? [node] : [])];
  for (const p of reveal) lines.push(`(allow file-read-data (subpath ${q(p)}))`);
  for (const p of policy.write) lines.push(`(allow file-write* (subpath ${q(p)}))`);
  lines.push('(allow file-write* (literal "/dev/null") (literal "/dev/tty") (literal "/dev/dtracehelper"))');
  if (policy.claudeLogin) {
    const dirs = [".claude", ".local/share/claude", ".local/bin", ".local/state/claude", ".cache/claude", "Library/Keychains", "Library/Preferences", "Library/Caches/claude-cli-nodejs"].map((d) => path.join(home, d));
    const re = `^${home.replace(/[.\\]/g, "\\$&")}/\\.claude\\.json`;
    for (const d of dirs) lines.push(`(allow file-read-data (subpath ${JSON.stringify(d)}))`);
    for (const d of [".claude", ".local/state/claude", ".cache/claude", "Library/Caches/claude-cli-nodejs", "Library/Keychains"]) lines.push(`(allow file-write* (subpath ${JSON.stringify(path.join(home, d))}))`);
    lines.push(`(allow file-read-data (regex #"${re}"))`, `(allow file-write* (regex #"${re}"))`);
  } else {
    lines.push('(deny mach-lookup (global-name "com.apple.SecurityServer") (global-name "com.apple.securityd.xpc") (global-name "com.apple.pasteboard.1"))');
  }
  if (policy.network === "loopback") {
    lines.push("(deny network*)", '(allow network* (local ip "localhost:*"))', '(allow network* (remote ip "localhost:*"))');
    for (const p of policy.write) lines.push(`(allow network* (subpath ${q(p)}))`);
  }
  return lines.join("\n");
}

const live = new Set<ChildProcess>();
function killGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  if (!child.pid) return;
  try { process.kill(-child.pid, signal); } catch { /* the group already exited */ }
}
process.on("exit", () => live.forEach((c) => killGroup(c, "SIGKILL")));

export function start(argv: string[], opts: Omit<ExecOptions, "timeoutMs" | "input" | "signal" | "tee">): ChildProcess {
  let [cmd, ...args] = argv as [string, ...string[]];
  if (opts.policy !== "trusted") {
    // Fail closed: there is no unsandboxed fallback.
    if (process.platform !== "darwin") throw new FactoryError("The factory's sandbox needs macOS (sandbox-exec). Run it on a Mac or a macOS runner.");
    args = ["-p", seatbelt(opts.policy), cmd, ...args];
    cmd = "/usr/bin/sandbox-exec";
  }
  // Never inherit the parent environment: it can hold tokens and session variables.
  const env = { PATH: process.env.PATH ?? "/usr/bin:/bin", LANG: "en_US.UTF-8", USER: os.userInfo().username, ...opts.env };
  const child = spawn(cmd, args, { cwd: opts.cwd, env: env as unknown as NodeJS.ProcessEnv, detached: true, stdio: ["pipe", "pipe", "pipe"] });
  live.add(child);
  child.on("close", () => live.delete(child));
  return child;
}

export async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return killGroup(child, "SIGKILL");
  const closed = new Promise<void>((r) => child.once("close", () => r()));
  killGroup(child, "SIGTERM");
  const t = setTimeout(() => killGroup(child, "SIGKILL"), 3000);
  await closed;
  clearTimeout(t);
  killGroup(child, "SIGKILL");
}

export function exec(argv: string[], opts: ExecOptions): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const child = start(argv, opts);
    let stdout = "", stderr = "", timedOut = false, aborted = false;
    const cap = 20_000_000;
    child.stdout!.setEncoding("utf8").on("data", (d: string) => {
      if (stdout.length < cap) stdout += d;
      if (opts.tee) fs.appendFileSync(opts.tee, redact(d));
    });
    child.stderr!.setEncoding("utf8").on("data", (d: string) => { if (stderr.length < cap) stderr += d; });
    const end = () => { killGroup(child, "SIGTERM"); setTimeout(() => killGroup(child, "SIGKILL"), 3000).unref(); };
    const timer = setTimeout(() => { timedOut = true; end(); }, opts.timeoutMs);
    const onAbort = () => { aborted = true; end(); };
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    if (opts.signal?.aborted) onAbort();
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (code) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      killGroup(child, "SIGKILL"); // leave no orphaned grandchildren
      resolve({ code, stdout, stderr, timedOut, aborted, ms: Date.now() - t0 });
    });
    child.stdin!.on("error", () => { /* the child may exit before reading stdin */ });
    child.stdin!.end(opts.input ?? "");
  });
}

export interface Workspace { dir: string; tmp: string; gitDirs: string[] }

/** Env and policy for running code an agent wrote: no login, no secrets, loopback only. */
export function productEnv(ws: Workspace, extra: Record<string, string> = {}): Record<string, string> {
  fs.mkdirSync(path.join(ws.tmp, "home"), { recursive: true });
  return { HOME: path.join(ws.tmp, "home"), TMPDIR: ws.tmp, CI: "1", NO_COLOR: "1", NEXT_TELEMETRY_DISABLED: "1", npm_config_cache: npmCache(), npm_config_update_notifier: "false", ...extra };
}
export function productPolicy(ws: Workspace, network: Policy["network"] = "loopback"): Policy {
  return { write: [ws.dir, ws.tmp, ...(network === "full" ? [npmCache()] : [])], read: ws.gitDirs, network };
}
function npmCache(): string {
  const dir = path.join(factoryHome(), "cache", "npm");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export async function shell(command: string, ws: Workspace, o: { timeoutMs: number; network?: Policy["network"]; env?: Record<string, string>; signal?: AbortSignal }): Promise<ExecResult> {
  const r = await exec(["/bin/sh", "-c", command], { cwd: ws.dir, policy: productPolicy(ws, o.network), env: productEnv(ws, o.env), timeoutMs: o.timeoutMs, signal: o.signal });
  return { ...r, stdout: redact(r.stdout), stderr: redact(r.stderr) };
}
