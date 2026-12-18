import fs from "node:fs";
import path from "node:path";
import { candidates, invoke } from "./agents.ts";
import { Improvement } from "./schema.ts";
import type { Store } from "./store.ts";
import { factoryHome, FactoryError, tail } from "./util.ts";

/** Groups recorded failures, then asks for proposals. It changes nothing itself. */
export async function improve(store: Store, say: (s: string) => void): Promise<void> {
  const failures = store.failures().filter((f) => f.category !== "interrupted");
  if (!failures.length) return say("No failures are recorded yet, so there is nothing to learn from.");
  const groups = new Map<string, typeof failures>();
  for (const f of failures) { const k = `${f.category} · ${f.summary.replace(/T\d+|S\d+|\d+/g, "#").slice(0, 80)}`; groups.set(k, [...(groups.get(k) ?? []), f]); }
  const ranked = [...groups].sort((a, b) => b[1].length - a[1].length);
  say("Recurring failures");
  for (const [k, list] of ranked.slice(0, 12)) say(`  ${String(list.length).padStart(3)}×  ${k}  (runs ${[...new Set(list.map((f) => f.run_id))].join(", ")})`);
  const prompt = `# Failures\n${ranked.slice(0, 20).map(([k, list]) => `## ${k} (${list.length}×)\n${list.slice(-3).map((f) => `#${f.id} run ${f.run_id} ${f.task_id}${f.resolved ? " resolved" : " unresolved"}\n${tail(f.evidence, 1200)}`).join("\n")}`).join("\n\n")}`;
  const dir = path.join(factoryHome(), "improve"), tmp = `${dir}.tmp`;
  fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(tmp, { recursive: true });
  const r = await invoke({ role: "improver", prompt, schema: Improvement, cwd: dir, tmp, timeoutMs: 600_000 }, candidates("improver")[0]!);
  if (!r.ok) throw new FactoryError(`Could not get proposals: ${r.message}`);
  const file = path.join(dir, `${new Date().toISOString().slice(0, 16).replace(":", "")}.md`);
  fs.writeFileSync(file, `# Proposed improvements\n\nNothing has been changed. Accept a factory change only after \`factory bench\` passes.\n\n${r.output.proposals.map((p, i) => `## ${i + 1}. ${p.pattern}\n\n- Root cause: ${p.rootCause}\n- Why it was missed: ${p.whyMissed}\n- Prevention (${p.destination}): ${p.prevention}\n- Evidence: ${p.evidence.join(", ")}`).join("\n\n") || "No pattern was worth a change."}\n`);
  say(`\n${fs.readFileSync(file, "utf8")}\nSaved to ${file}`);
}
