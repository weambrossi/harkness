# Handoff: software factory

Written 2026-12-18. Delete this file once its open items are closed.

## The job

The owner asked for an autonomous software factory: describe a product, get working software with independently verified evidence. It must use their **Claude Max** and **Codex (ChatGPT Plus)** plans and **GitHub Actions**. Their instructions: be honest about failures, do not overengineer, never weaken a gate to get a pass.

Work only in this worktree (branch `factory`). Other agents are using the main checkout. The branch is pushed, with no pull request yet. Ask the owner before pushing again or opening one; the repository is public.

Start with [CLAUDE.md](CLAUDE.md), then [docs/architecture.md](docs/architecture.md).

## Where it stands

**Verified here by running it** (`npm run verify` exits 0, factory version `c75cbd68a224`)
- 16 tests, 14 of 14 scripted benchmarks, and 13 of 13 sabotaged safeguards caught.
- `factory doctor --live`: Claude on Max and Codex on Plus both answered.
- `factory verify` on a clone of Harkness: setup, lint, types, tests and architecture passed. Its `server` entry has not been tried.

**Live runs with real agents: 2 of 5 finished as hoped**

| Run | Result |
|---|---|
| L04 refactor | Verified; the separate oracle agreed |
| L05 contradictory request | Stopped and asked, built nothing |
| L02 CSV export | **Not verified.** 13/13 hidden scenarios passed; blocked in review |
| L03 prefix bug | **Not verified.** 17/17 hidden scenarios passed; blocked in review |
| First app, flat expenses | **Failed** at the fix limit. Scenarios, checks and architecture passed; review objected each round |

Reports are in `bench/results/live/`. No new app has gone from request to verified with real agents yet. The last L02 to L05 runs started on older engine code and some prompts changed while they ran, so the version recorded beside them is not exact.

## The main open problem: review does not converge

All three failures were the Codex reviewer raising new blockers each round. Some were real (double submit charges twice, cross-site writes, unbounded request body). Some were not reasonable (1.7 million entries, two servers on one data folder, a Node warning, a bug older than the change).

Changes made since, **not yet tried with real agents**:
- Later reviews see earlier findings, and the first must list everything.
- Blockers are limited to realistic use and to problems the change causes (`prompts/reviewer.md`).
- A fix round may edit the file a blocker names (`remediate` in `src/engine.ts`).
- At the limit a person accepts the remaining objections or asks for more (B14).
- The analyst no longer demands empty stderr, and sets limits on sizes.

## Do next

1. Run `factory bench --live L03 L02`, then `factory bench --live L01` (a new web app). Expect 5 to 20 minutes each. Read each report, not just the result. If review still drips, look at the prompt and the round limit before adding machinery.
2. With the owner's go-ahead, open a pull request. `ci.yml` runs on pull requests and on `main`, not on a plain branch push, so it has not run yet.
3. The owner sets up the `factory` environment and token (steps in [README](README.md)). Then try `factory-run.yml` once.
4. Continue with [docs/roadmap.md](docs/roadmap.md).

## Never exercised

Treat these as unproven, whatever the docs say:
- Both GitHub workflows. They parse as YAML; nothing has run on GitHub. `ci-export` has not been run either.
- `release --deploy`, the smoke test and the deployment rollback. Plain release and rollback are covered by B01.
- Release when the target branch has moved.
- `revise`, `cancel`, `retire`, `learn`, `improve` and `inspect <run> live`.
- Falling back from Codex to Claude, and the budget stop.
- Upgrading an existing `~/.factory` database: there are no migrations, and `CREATE TABLE IF NOT EXISTS` will not add columns.

## Good to know

- The npm install of Codex on this Mac is broken (its native binary is missing). `findCodex()` uses the one inside the ChatGPT app instead.
- `zod`, `tsc` and Node types resolve from the repository root's `node_modules`. This worktree has none of its own and finds the main checkout's.
- Codex can be slow: one scenario call took 9 minutes. Evaluator calls stop at 15.
- Any change to `src/`, `prompts/` or `bench/*.ts` changes the version. Run `factory bench`, then `factory policy --accept`.
- Do not edit prompts while a live run is going. They are read from disk at each call.
- Outside this folder the work added only `factory.config.json`, `.github/workflows/` and `.claude/skills/factory/`. No existing file was changed.
- State from the failed live runs is in temporary folders named `factory-L02-*` and `factory-L03-*` under the system temp directory. macOS will clear it; the reports above are the lasting copy.
