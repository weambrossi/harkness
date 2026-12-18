import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const factoryRoot = path.resolve(import.meta.dirname, "..");

/** All factory state lives outside product repos, so no agent workspace contains it. */
export function factoryHome(): string {
  const home = process.env.FACTORY_HOME ?? path.join(os.homedir(), ".factory");
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  return fs.realpathSync(home);
}

export const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");
export const now = (): string => new Date().toISOString();
export const newId = (prefix: string): string => `${prefix}${randomBytes(3).toString("hex")}`;
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const tail = (s: string, n = 4000): string => (s.length > n ? `[...${s.length - n} chars cut]\n${s.slice(-n)}` : s);

/** Key order must not change a document's hash. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}

export const SECRET_PATTERNS: RegExp[] = [
  /\bsk-ant-[A-Za-z0-9_-]{16,}/g,
  /\bsk-(?:proj-|or-v1-)?[A-Za-z0-9_-]{24,}/g,
  /gh[pousr]_[A-Za-z0-9]{30,}/g,
  /github_pat_[A-Za-z0-9_]{40,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /xox[abprs]-[A-Za-z0-9-]{10,}/g,
  /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/g,
  /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g,
];

export function redact(text: string): string {
  return SECRET_PATTERNS.reduce((t, p) => t.replace(p, "[REDACTED]"), text);
}

/** Glob with `**`, `*` and `?`. A pattern ending in `/` covers the whole directory. */
export function matchGlob(file: string, pattern: string): boolean {
  const p = pattern.replace(/^\.\//, "").replace(/\/$/, "/**");
  const source = p
    .split(/(\*\*\/|\*\*|\*|\?)/)
    .map((part) =>
      part === "**/" ? "(?:.*/)?" : part === "**" ? ".*" : part === "*" ? "[^/]*" : part === "?" ? "[^/]" : part.replace(/[.+^${}()|[\]\\]/g, "\\$&"),
    )
    .join("");
  return new RegExp(`^${source}$`).test(file);
}

export function globsOverlap(a: string[], b: string[]): boolean {
  const prefix = (g: string) => g.replace(/^\.\//, "").split(/[*?]/)[0] ?? "";
  return a.some((x) =>
    b.some((y) => {
      if (matchGlob(x, y) || matchGlob(y, x)) return true;
      const wild = /[*?]|\/$/;
      if (!wild.test(x) && !wild.test(y)) return false;
      const [px, py] = [prefix(x), prefix(y)];
      return wild.test(x) && wild.test(y) ? px.startsWith(py) || py.startsWith(px) : false;
    }),
  );
}

export function walk(dir: string, skip = /^(node_modules|\.git|\.next|dist|build|coverage)$/): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (skip.test(e.name)) return [];
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p, skip) : e.isFile() ? [p] : [];
  });
}

export class FactoryError extends Error {}
