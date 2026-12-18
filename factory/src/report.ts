import fs from "node:fs";
import path from "node:path";
import { git, tryGit } from "./git.ts";
import type { Spec } from "./schema.ts";
import type { CallRow, CheckRow, Run, Store } from "./store.ts";

export function specMarkdown(s: Spec): string {
  const list = (title: string, items: string[]) => (items.length ? `\n## ${title}\n\n${items.map((i) => `- ${i}`).join("\n")}\n` : "");
  return `# ${s.title}\n\nKind: ${s.kind} · Surface: ${s.surface}\n\n${s.problem}\n${list("Users", s.users)}${list("User stories", s.stories)}\n## Requirements\n\n${s.requirements.map((r) => `### ${r.id} (${r.type.replace("_", " ")})\n\n${r.text}\n\n${r.criteria.map((c) => `- **${c.id}** ${c.text}`).join("\n")}`).join("\n\n")}\n\n## Public interface\n\n${s.publicInterface}\n${list("Edge cases", s.edgeCases)}${list("Failure scenarios", s.failureScenarios)}${list("Constraints", s.constraints)}${list("Not included", s.nonGoals)}${list("Assumptions", s.assumptions)}${list("Conflicts", s.conflicts)}${list("Open questions", s.blockingQuestions.map((q) => `${q.question} (${q.options.join(" / ")})`))}${list("Definition of done", s.definitionOfDone)}`;
}

const secs = (ms: number) => (ms < 60_000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`);
export const cost = (calls: CallRow[]): number => calls.reduce((s, c) => s + c.cost_usd, 0);
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

export interface Trace { requirement: string; text: string; criteria: { id: string; scenarios: { id: string; status: string }[]; uncovered: string }[]; tasks: { id: string; commit: string; tests: string[] }[] }

/** Requirement → scenario → task → commit → test → result. */
export function trace(store: Store, id: string): Trace[] {
  const spec = store.doc(id, "spec")?.value, set = store.doc(id, "scenarios")?.value;
  if (!spec) return [];
  const run = store.run(id), tasks = store.tasks(id), checks = store.checks(id).filter((c) => c.scope === "acceptance");
  return spec.requirements.map((r) => ({
    requirement: r.id, text: r.text,
    criteria: r.criteria.map((c) => ({
      id: c.id, uncovered: set?.uncovered.find((u) => u.criterion === c.id)?.reason ?? "",
      scenarios: (set?.scenarios ?? []).filter((s) => s.criteria.includes(c.id)).map((s) => ({ id: s.id, status: checks.filter((x) => x.name === s.id).at(-1)?.status ?? "not_run" })),
    })),
    tasks: tasks.filter((t) => t.task.requirements.includes(r.id)).map((t) => ({
      id: t.id, commit: t.commit_sha.slice(0, 8),
      tests: t.commit_sha ? (tryGit(run.product, "diff", "--name-only", t.base_sha, t.commit_sha) ?? "").split("\n").filter((f) => /test|spec/i.test(f) && !f.startsWith("docs/")) : [],
    })),
  }));
}

export function writeReport(store: Store, id: string): string {
  const run = store.run(id), spec = store.doc(id, "spec")?.value, calls = store.calls(id), checks = store.checks(id), failures = store.failures(id), tasks = store.tasks(id);
  const head = run.verified_sha || tryGit(run.product, "rev-parse", run.branch) || "";
  const latest = (scope: string): CheckRow[] => { const rows = checks.filter((c) => c.scope === scope && c.sha === head); return [...new Map(rows.map((r) => [r.name, r])).values()]; };
  const scripted = calls.some((c) => c.provider === "scripted");
  const makers = new Set(calls.filter((c) => c.role === "implementer" && c.status === "ok").map((c) => c.provider));
  const judges = new Set(calls.filter((c) => (c.role === "scenario_author" || c.role === "reviewer") && c.status === "ok").map((c) => c.provider));
  const same = [...judges].some((j) => makers.has(j));
  const table = (rows: CheckRow[]) => (rows.length ? `| Check | Result | Time |\n|---|---|---|\n${rows.map((r) => `| ${r.name} | ${r.status.replace("_", " ")} | ${secs(r.ms)} |`).join("\n")}` : "Not run.");
  const traces = trace(store, id), gaps = store.doc(id, "scenarios")?.value.uncovered ?? [];
  const md = `# ${spec?.title ?? "Run"} (${id})

**${run.status.replace("_", " ")}** at stage ${run.stage}. ${run.reason}
${scripted ? "\n> This run used scripted agents, not a model. It tests the factory, not a product.\n" : ""}
Request: ${run.request}

- Started ${run.created}; last change ${run.updated}
- Commit ${head.slice(0, 12) || "none"}; branch ${run.branch}; started from ${run.base_sha.slice(0, 12)}
- ${calls.length} agent calls, ${secs(calls.reduce((s, c) => s + c.ms, 0))} of agent time, $${cost(calls).toFixed(2)} at API list prices (a plan login is not billed this; Codex reports no cost)
- ${run.remediations} round(s) of fixes after acceptance or review
- Builder: ${[...makers].join(", ") || "none yet"}. Evaluator and reviewer: ${[...judges].join(", ") || "none yet"}${same ? " (same vendor, separate context)" : ""}

## Checks on the final commit

${table(latest("integration"))}

## Hidden acceptance scenarios

${table(latest("acceptance"))}
${gaps.length ? `\n**Not independently checked:**\n\n${gaps.map((g) => `- ${g.criterion}: ${g.reason}`).join("\n")}\n` : ""}${latest("regression").length ? `\n## Regression scenarios from earlier releases\n\n${table(latest("regression"))}\n` : ""}
## Review

${latest("review").map((r) => `**${r.name}: ${r.status}**\n\n${r.detail}`).join("\n\n") || "Not run."}

${store.approvals(id).length ? `## Your decisions\n\n${store.approvals(id).map((a) => `- ${a.id} ${a.kind.replace(/_/g, " ")}: **${a.status}**. ${cell(a.detail)}`).join("\n")}\n\n` : ""}## Traceability

| Requirement | Criterion → scenarios | Tasks → commits | Developer tests |
|---|---|---|---|
${traces.map((t) => `| ${t.requirement} ${cell(t.text).slice(0, 90)} | ${t.criteria.map((c) => `${c.id} → ${c.scenarios.map((s) => `${s.id} ${s.status}`).join(", ") || `not covered: ${cell(c.uncovered)}`}`).join("<br>")} | ${t.tasks.map((x) => `${x.id} ${x.commit}`).join("<br>")} | ${[...new Set(t.tasks.flatMap((x) => x.tests))].join("<br>") || "none"} |`).join("\n")}

## Tasks

${tasks.map((t) => `- ${t.id} ${t.task.title}: ${t.status}, ${t.attempts} attempt(s)`).join("\n") || "None yet."}

## Failures along the way

${failures.map((f) => `- #${f.id} ${f.category.replace(/_/g, " ")}${f.task_id ? ` (${f.task_id})` : ""}: ${cell(f.summary)}${f.resolved ? " — resolved" : ""}`).join("\n") || "None."}

## Agent calls

| Role | Provider | Model | Result | Time | Tokens in / cached / out | Est. cost |
|---|---|---|---|---|---|---|
${calls.map((c) => `| ${c.role}${c.task_id ? ` ${c.task_id}` : ""} | ${c.provider} | ${c.model} | ${c.status} | ${secs(c.ms)} | ${c.input_tokens} / ${c.cached_tokens} / ${c.output_tokens} | ${c.provider === "codex" ? "not reported" : `$${c.cost_usd.toFixed(2)}`} |`).join("\n")}
${run.release_sha ? `\n## Release\n\nCommit ${run.release_sha}, tag factory-${id}. Undo with \`factory rollback ${id}\`.\n\n${table(checks.filter((c) => c.scope === "release"))}\n` : ""}`;
  store.artifact(id, "report.json", JSON.stringify({ run, trace: traces, tasks, checks, failures, calls, changed: head ? (tryGit(run.product, "diff", "--stat", run.base_sha, head) ?? "") : "" }, null, 2));
  return store.artifact(id, "report.md", md);
}

/** Outcome measures. Small samples: read the individual runs before any percentage. */
export function metrics(store: Store, product?: string): Record<string, string> {
  const runs = store.runs(product).filter((r) => !store.calls(r.id).some((c) => c.provider === "scripted"));
  const ids = new Set(runs.map((r) => r.id));
  const calls = store.calls().filter((c) => ids.has(c.run_id)), failures = store.failures().filter((f) => ids.has(f.run_id));
  const accepted = runs.filter((r) => ["verified", "released", "rolled_back"].includes(r.status)), released = runs.filter((r) => r.release_sha);
  const rate = (n: number, d: number) => (d ? `${n}/${d} (${Math.round((100 * n) / d)}%)` : "no data");
  const acceptance = runs.map((r) => store.checks(r.id).filter((c) => c.scope === "acceptance")).filter((c) => c.length);
  const firstPass = acceptance.filter((rows) => rows.filter((c) => c.sha === rows[0]!.sha).every((c) => c.status === "passed")).length;
  const human = runs.filter((r) => store.events(r.id).some((e) => e.type === "human.note" || e.type === "approval.decided")).length;
  const lead = accepted.map((r) => { const ev = store.events(r.id); const a = ev.find((e) => e.type === "spec.agreed"), b = ev.findLast((e) => e.type === "verified"); return a && b ? Date.parse(b.ts) - Date.parse(a.ts) : null; }).filter((x): x is number => x !== null).sort((a, b) => a - b);
  const failed = failures.filter((f) => f.task_id.startsWith("T")), flaky = new Set<string>();
  const seen = new Map<string, Set<string>>();
  for (const r of runs) for (const c of store.checks(r.id)) if (c.status === "passed" || c.status === "failed") { const k = `${c.sha}|${c.scope}|${c.name}`; seen.set(k, (seen.get(k) ?? new Set()).add(c.status)); if (seen.get(k)!.size > 1) flaky.add(k); }
  return {
    "Runs": String(runs.length),
    "Verified": rate(accepted.length, runs.filter((r) => !["running", "ready", "waiting"].includes(r.status)).length),
    "First-pass acceptance": rate(firstPass, acceptance.length),
    "Median time from agreed spec to verified": lead.length ? secs(lead[Math.floor(lead.length / 2)]!) : "no data",
    "Estimated cost per verified change (API list price, Claude only)": accepted.length ? `$${(cost(calls) / accepted.length).toFixed(2)}` : "no data",
    "Runs needing a person mid-run": rate(human, runs.length),
    "Task failures recovered without a person": rate(failed.filter((f) => f.resolved).length, failed.length),
    "Escaped defects (bug runs linked to a release)": String(runs.filter((r) => r.escaped_from).length),
    "Rolled back releases": rate(runs.filter((r) => r.status === "rolled_back").length, released.length),
    "Checks that both passed and failed on one commit (flaky)": rate(flaky.size, seen.size),
  };
}

export function nextAction(run: Run): string {
  return run.status === "verified" ? `factory release ${run.id}` : run.status === "paused" || run.status === "ready" ? `factory resume ${run.id}` : "";
}
export const reportPath = (store: Store, id: string): string => path.join(store.runDir(id), "report.md");
export const readReport = (store: Store, id: string): string => fs.readFileSync(writeReport(store, id), "utf8");
export const diffStat = (run: Run): string => git(run.product, "diff", "--stat", run.base_sha, run.branch);
