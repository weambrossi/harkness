/**
 * Runs after `next build`. Fails the build if any secret value (or the name of a
 * secret env var) appears in the client bundle under .next/static.
 */
import fs from "node:fs";
import path from "node:path";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

const SECRET_VARS = ["OPENROUTER_API_KEY", "ELEVENLABS_API_KEY", "CLASS_PASSCODE", "SESSION_SECRET"];
const staticDir = path.join(process.cwd(), ".next", "static");

if (!fs.existsSync(staticDir)) {
  console.error("check-no-secrets: .next/static not found; run `next build` first.");
  process.exit(1);
}

const needles = new Map<string, string>();
for (const name of SECRET_VARS) {
  needles.set(name, name);
  const value = process.env[name]?.trim();
  if (value && value.length >= 8) needles.set(value, `value of ${name}`);
}

function* walk(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (/\.(js|mjs|css|html|json|map|txt)$/.test(entry.name)) yield full;
  }
}

const leaks: string[] = [];
for (const file of walk(staticDir)) {
  const content = fs.readFileSync(file, "utf8");
  for (const [needle, label] of needles) {
    if (content.includes(needle)) leaks.push(`${label} found in ${path.relative(process.cwd(), file)}`);
  }
}

if (leaks.length) {
  console.error("check-no-secrets: secrets reached the client bundle:\n  " + leaks.join("\n  "));
  process.exit(1);
}
console.log(`check-no-secrets: client bundle clean (${needles.size} patterns checked).`);
