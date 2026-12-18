# Testing and benchmarks

| Command | Proves | Needs a model |
|---|---|---|
| `npm test` | Each part works: sandbox, gates, store, scenario runner, browser | No |
| `factory bench` | The whole workflow reacts correctly to good and bad work | No |
| `npm run mutants` | The benchmarks notice when a safeguard is broken | No |
| `factory bench --live` | Real agents deliver real changes | Yes |
| `npm run verify` | All of the above except live, plus types, docs and policy | No |

**Scripted benchmarks** (`bench/cases.ts`) replace only the model. The engine, git, sandbox, checks, scenarios and release are real. Scripts are needed because a real model will not reliably misbehave on cue. Reports from these runs say so at the top, and they are left out of effectiveness measures.

**Live benchmarks** (`bench/live.ts`) use your plans. Each has an oracle written before any run that uses the verified commit directly, so the factory does not grade itself.

| Required case | Benchmark |
|---|---|
| New application | B01, L01 |
| Feature in an existing app | B02, L02 |
| Bug with a regression test | B03, L03 |
| Refactor that preserves behaviour | B04, L04 |
| Ambiguous requirement | B05, L05 |
| Failed dependency, interrupted run | B06, B13 |
| Architectural violation | B07 |
| Passes unit tests, fails acceptance | B08 |
| Parallel tasks that conflict | B09 |
| Human authorization | B10 |
| Tampering with verification | B11 |
| A wrong acceptance scenario | B12 |
| A reviewer that keeps objecting | B14 |

## How a product is judged

1. **Baseline.** The starting commit must pass its own checks. For a change, at least one hidden scenario must fail on it, and scenarios for behaviour that must stay must pass.
2. **Per task.** Gates on the diff, then every check.
3. **Integrated.** A clean checkout of the merged commit: checks, red check, hidden scenarios, and the scenarios of every earlier release.
4. **Review.** Only a blocker with a concrete failure stops a release. A clean review never overrides a failed check.

Results are passed, failed, blocked (could not run), skipped (does not apply) or not run. Only passed counts. Skipped counts only for a check that does not apply.
