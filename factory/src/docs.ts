import fs from "node:fs";
import path from "node:path";
import { factoryRoot, walk } from "./util.ts";

/** Finds dead links, missing source paths and unknown commands in the factory's docs. */
export function docsCheck(root = factoryRoot): string[] {
  const out: string[] = [];
  const cli = fs.readFileSync(path.join(factoryRoot, "src", "cli.ts"), "utf8");
  const commands = new Set([...cli.matchAll(/case "([a-z-]+)"|command === "([a-z-]+)"/g)].map((m) => m[1] ?? m[2]!));
  for (const file of walk(root).filter((f) => f.endsWith(".md") && !f.includes(`${path.sep}results${path.sep}`))) {
    const text = fs.readFileSync(file, "utf8"), rel = path.relative(root, file);
    for (const m of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) if (!/^[a-z]+:/i.test(m[1]!) && !fs.existsSync(path.resolve(path.dirname(file), m[1]!))) out.push(`${rel}: broken link ${m[1]}`);
    for (const m of text.matchAll(/`((?:src|prompts|bench|test|docs|bin)\/[\w./-]+)`/g)) if (!rel.startsWith("prompts") && !fs.existsSync(path.join(root, m[1]!))) out.push(`${rel}: missing file ${m[1]}`);
    for (const m of text.matchAll(/(?:^|`)(?:factory|bin\/factory) ([a-z][a-z-]+)/gm)) if (!commands.has(m[1]!)) out.push(`${rel}: unknown command "factory ${m[1]}"`);
  }
  return out;
}
