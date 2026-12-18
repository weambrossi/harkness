import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Workspace } from "./sandbox.ts";
import { FactoryError } from "./util.ts";

/** Hooks are disabled: a product's hooks must not run with the factory's privileges. */
export function git(cwd: string, ...args: string[]): string {
  try {
    return execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", "-c", "core.fsmonitor=false", ...args], {
      cwd, encoding: "utf8", maxBuffer: 100_000_000, stdio: ["ignore", "pipe", "pipe"],
    }).trimEnd();
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string };
    throw new FactoryError(`git ${args.slice(0, 3).join(" ")} failed: ${(err.stderr || err.stdout || String(e)).trim()}`);
  }
}
export function tryGit(cwd: string, ...args: string[]): string | null {
  try { return git(cwd, ...args); } catch { return null; }
}

export function commonDir(repo: string): string {
  return fs.realpathSync(path.resolve(repo, git(repo, "rev-parse", "--git-common-dir")));
}

/** A worktree isolates source files only. The sandbox isolates execution. */
export function createWorkspace(repo: string, dir: string, branch: string | null, at: string): Workspace {
  removeWorkspace(repo, dir);
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  if (branch) git(repo, "worktree", "add", "-q", "-B", branch, dir, at);
  else git(repo, "worktree", "add", "-q", "--detach", dir, at);
  return openWorkspace(repo, dir);
}
export function openWorkspace(repo: string, dir: string): Workspace {
  const tmp = `${dir}.tmp`;
  fs.mkdirSync(tmp, { recursive: true });
  return { dir: fs.realpathSync(dir), tmp: fs.realpathSync(tmp), gitDirs: [commonDir(repo)] };
}
export function removeWorkspace(repo: string, dir: string): void {
  if (fs.existsSync(dir)) tryGit(repo, "worktree", "remove", "--force", "--force", dir);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(`${dir}.tmp`, { recursive: true, force: true });
  tryGit(repo, "worktree", "prune");
}

export interface Change { status: string; file: string }
/** Stage everything in the workspace and list what differs from `base`. */
export function stagedChanges(ws: Workspace, base: string): Change[] {
  git(ws.dir, "add", "-A");
  const out = git(ws.dir, "diff", "--cached", "--name-status", "--no-renames", "-z", base);
  const parts = out.split("\0").filter(Boolean);
  const changes: Change[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) changes.push({ status: parts[i]!, file: parts[i + 1]! });
  return changes;
}
export function commit(cwd: string, message: string): string {
  git(cwd, "add", "-A");
  if (git(cwd, "status", "--porcelain")) {
    const who = tryGit(cwd, "config", "user.email") ? [] : ["-c", "user.name=Software Factory", "-c", "user.email=factory@localhost"];
    git(cwd, ...who, "commit", "-q", "-m", message);
  }
  return git(cwd, "rev-parse", "HEAD");
}
export function mergeCommit(cwd: string, branch: string, message: string): { ok: true; sha: string } | { ok: false; files: string[] } {
  const who = tryGit(cwd, "config", "user.email") ? [] : ["-c", "user.name=Software Factory", "-c", "user.email=factory@localhost"];
  try {
    git(cwd, ...who, "merge", "--no-ff", "-q", "-m", message, branch);
    return { ok: true, sha: git(cwd, "rev-parse", "HEAD") };
  } catch (e) {
    const files = (tryGit(cwd, "diff", "--name-only", "--diff-filter=U") ?? "").split("\n").filter(Boolean);
    tryGit(cwd, "merge", "--abort");
    if (!files.length) throw e;
    return { ok: false, files };
  }
}
export const show = (cwd: string, ref: string, file: string): string | null => tryGit(cwd, "show", `${ref}:${file}`);
