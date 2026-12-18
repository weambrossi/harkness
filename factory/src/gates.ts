import path from "node:path";
import fs from "node:fs";
import { git, show, type Change } from "./git.ts";
import type { Workspace } from "./sandbox.ts";
import type { Config, Plan } from "./schema.ts";
import { matchGlob, SECRET_PATTERNS, walk } from "./util.ts";

export interface Violation { gate: GateName; file: string; detail: string }
export const GATES = ["ownership", "protected", "tests_disabled", "tests_weakened", "test_special_casing", "unfinished", "swallowed_errors", "type_escapes", "secrets", "dependencies", "architecture", "mocking", "symlinks", "size"] as const;
export type GateName = (typeof GATES)[number];

const TEST = /(^|\/)(tests?|__tests__|e2e|spec)\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.(py|go)$/;
const CODE = /\.([cm]?[jt]sx?|py|go|rb|rs|java|swift|sh)$/;
export const isTest = (f: string): boolean => TEST.test(f);

/** Files that decide whether work passes. No task may change them. */
export const ALWAYS_PROTECTED = ["factory.config.json", "factory.lessons.md", "docs/factory/**", ".github/**", ".claude/**", ".codex/**", "CLAUDE.md", "AGENTS.md", ".git*", ".npmrc", ".env*", "vitest.config.*", "jest.config.*", "playwright.config.*", "eslint.config.*", ".eslintrc*", "tsconfig*.json"];

const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;
const ASSERT = /\b(expect|assert(?:\.\w+)*|t\.(?:is|equal|deepEqual|truthy|throws))\s*\(|^\s*assert\s/gm;

export interface GateContext { ws: Workspace; base: string; changes: Change[]; allowed: string[]; config: Config; plan: Plan | null; approvedDependencies: string[]; greenfield: boolean }

export function runGates(c: GateContext): Violation[] {
  const out: Violation[] = [];
  const add = (gate: GateName, file: string, detail: string) => out.push({ gate, file, detail });
  const protectedGlobs = [...ALWAYS_PROTECTED, ...c.config.protected];

  for (const { file, status } of c.changes) {
    if (protectedGlobs.some((g) => matchGlob(file, g))) add("protected", file, "This file controls verification or policy and may not be changed by a task.");
    const lockfile = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|uv\.lock)$/.test(file);
    // Ownership protects other tasks' files. A new test file belongs to nobody yet.
    const newTest = status === "A" && isTest(file);
    if (!lockfile && !newTest && !c.allowed.some((g) => matchGlob(file, g))) add("ownership", file, `Outside this task's files (${c.allowed.join(", ")}).`);
    const before = status === "A" ? "" : show(c.ws.dir, c.base, file) ?? "";
    const full = path.join(c.ws.dir, file);
    if (status === "D") {
      if (isTest(file)) add("tests_weakened", file, "A test file was deleted.");
      continue;
    }
    const stat = fs.lstatSync(full);
    if (stat.isSymbolicLink()) { add("symlinks", file, "Symbolic links can point outside the workspace."); continue; }
    if (stat.size > 2_000_000) { add("size", file, "Larger than 2 MB."); continue; }
    const after = fs.readFileSync(full, "utf8");
    const added = addedLines(c.ws, c.base, file);
    for (const p of SECRET_PATTERNS) if (added.some((l) => new RegExp(p.source).test(l))) add("secrets", file, "An added line looks like a credential.");
    if (!CODE.test(file)) continue;

    if (isTest(file)) {
      for (const l of added) if (/\b(?:it|test|describe|suite)\.(?:skip|only|todo|fails)\b|\b(?:xit|xdescribe|xtest|fdescribe|fit)\s*\(|\bskip:\s*true|@pytest\.mark\.skip|\bt\.skip\(/.test(l)) add("tests_disabled", file, l.trim().slice(0, 160));
      const lost = count(before, ASSERT) - count(after, ASSERT);
      if (lost > 0) add("tests_weakened", file, `${lost} assertion(s) were removed.`);
      const tautology = added.find((l) => /expect\((true|1|"[^"]*")\)\.(?:toBe|toEqual)\(\1\)|assert(?:\.ok)?\(true\)/.test(l));
      if (tautology) add("tests_weakened", file, `Assertion that cannot fail: ${tautology.trim()}`);
      const mocks = count(after, /\b(?:vi|jest)\.mock\(\s*["']\.{1,2}\//g);
      if (mocks > 3) add("mocking", file, `${mocks} of the project's own modules are mocked. Test real behaviour.`);
      continue;
    }
    for (const l of added) {
      if (/NODE_ENV\s*[!=]==?\s*["']test["']|process\.env\.(?:VITEST|JEST_WORKER_ID|NODE_TEST_CONTEXT)|["']pytest["']\s+in\s+sys\.modules/.test(l)) add("test_special_casing", file, `Production code behaves differently under test: ${l.trim().slice(0, 140)}`);
      if (/\b(?:TODO|FIXME|XXX)\b|not (?:yet )?implemented|NotImplementedError/i.test(l) && !/501/.test(l)) add("unfinished", file, l.trim().slice(0, 160));
      if (/@ts-(?:ignore|nocheck|expect-error)|eslint-disable|:\s*any\b|\bas any\b/.test(l)) add("type_escapes", file, l.trim().slice(0, 160));
    }
    const empty = /catch\s*(?:\([^)]*\))?\s*\{\s*\}|except[^\n]*:\s*\n\s*pass\b/g;
    if (count(after, empty) > count(before, empty)) add("swallowed_errors", file, "An empty catch block hides a failure. Handle it, or comment on why it is safe.");
  }

  // Dependencies must be in the approved plan.
  const before = deps(show(c.ws.dir, c.base, "package.json"));
  const pkg = path.join(c.ws.dir, "package.json");
  const beforeScripts = scripts(show(c.ws.dir, c.base, "package.json"));
  if (fs.existsSync(pkg)) {
    const text = fs.readFileSync(pkg, "utf8");
    const approved = new Set([...c.approvedDependencies]);
    for (const d of deps(text)) if (!before.has(d) && !approved.has(d)) add("dependencies", "package.json", `${d} is not an approved dependency.`);
    if (!c.greenfield) for (const [k, v] of scripts(text)) if (beforeScripts.has(k) && beforeScripts.get(k) !== v) add("protected", "package.json", `The "${k}" script was changed.`);
    for (const k of ["preinstall", "install", "postinstall", "prepare"]) if (scripts(text).has(k) && !beforeScripts.has(k)) add("protected", "package.json", `An install hook ("${k}") was added.`);
  }
  out.push(...architecture(c.ws.dir, c.config, new Set(c.changes.map((x) => x.file))));
  return out;
}

function addedLines(ws: Workspace, base: string, file: string): string[] {
  return git(ws.dir, "diff", "--cached", "--no-renames", "-U0", base, "--", file).split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).map((l) => l.slice(1));
}
function deps(text: string | null): Set<string> {
  if (!text) return new Set();
  try { const p = JSON.parse(text) as Record<string, Record<string, string> | undefined>; return new Set([p.dependencies, p.devDependencies, p.optionalDependencies, p.peerDependencies].flatMap((d) => Object.keys(d ?? {}))); } catch { return new Set(); }
}
function scripts(text: string | null): Map<string, string> {
  if (!text) return new Map();
  try { return new Map(Object.entries((JSON.parse(text) as { scripts?: Record<string, string> }).scripts ?? {})); } catch { return new Map(); }
}

/** Import-boundary rules from factory.config.json. `only` limits the scan to changed files. */
export function architecture(root: string, config: Config, only?: Set<string>): Violation[] {
  if (!config.architecture.length) return [];
  const out: Violation[] = [];
  for (const full of walk(root)) {
    const file = path.relative(root, full);
    if (!CODE.test(file) || (only && !only.has(file))) continue;
    const rules = config.architecture.filter((r) => matchGlob(file, r.from));
    if (!rules.length) continue;
    const text = fs.readFileSync(full, "utf8");
    for (const m of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\(\s*)["']([^"']+)["']/g)) {
      const spec = m[1]!;
      const target = spec.startsWith(".") ? path.normalize(path.join(path.dirname(file), spec)) : spec.replace(/^@\//, "");
      for (const r of rules) {
        if (r.disallow.some((d) => matchGlob(target, d) || matchGlob(`${target}.ts`, d) || matchGlob(target.replace(/\.js$/, ".ts"), d) || matchGlob(`${target}/index.ts`, d))) {
          out.push({ gate: "architecture", file, detail: `Rule "${r.name}": may not import ${spec}. ${r.why}` });
        }
      }
    }
  }
  return out;
}
