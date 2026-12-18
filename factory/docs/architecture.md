# Architecture

One command-line program and one SQLite file. No server, queue or agent framework.

```
request → specify → scenarios → plan → build → accept → review → package → release
            you read ──┘  you read ──┘   ↑         │        │                you approve
                                         └── fix ──┴────────┘  (bounded)
```

## Stages

| Stage | Who | Output | Moves on when |
|---|---|---|---|
| specify | Claude, read-only | Spec with ids R1, R1.1 | Code accepts its shape; no open question; you accept it |
| scenarios | Codex, sees only the spec | Hidden scenarios S1… | Every criterion is covered or excused; they behave correctly on the current product |
| plan | Claude, read-only | Tasks T1… with files and dependencies | Every requirement has a task; no cycles; you accept it |
| build | Claude, one task per workspace | One commit per task, merged one at a time | Gates and checks pass alone, and again after merging |
| accept | Code | Results for one exact commit | Every check and scenario passes in a clean checkout |
| review | Codex, read-only | Findings | No blocker |
| package | Code | Report and verified commit | `unverified()` finds nothing missing |
| release | Code, after you confirm | Merge commit and tag | The merged tree equals the verified tree |

Every stage can be re-entered. State is written after each step, so `factory resume` continues from the last finished one. An interrupted task restarts from its last good commit and does not lose an attempt.

Limits, all in `factory.config.json`: attempts per task, fix rounds, agent calls, estimated cost, and minutes per agent and per check. The same failure three times stops a task early.

## Twelve responsibilities, five working contexts

| Responsibility | Where it lives |
|---|---|
| Orchestrator | Code: `src/engine.ts` |
| Product Analyst | `prompts/analyst.md` |
| Architect, Planner | `prompts/planner.md` (one call; the design and the split depend on each other) |
| Implementation Agent, developer tests | `prompts/implementer.md` |
| Independent Evaluator | `prompts/scenario_author.md` writes; code runs and judges |
| Code and Security Reviewer | `prompts/reviewer.md` |
| Integration Agent | Code: the merge queue in `src/engine.ts`. A conflict goes back to the builder |
| Release Engineer | Code: `release` and `rollback` in `src/engine.ts` |
| Maintenance Agent | `factory improve` with `prompts/improver.md`; docs drift in `src/docs.ts` |

A rare sixth call, `prompts/adjudicator.md`, runs when the same scenarios fail twice. It can ask you to change a scenario. It cannot change one. Agents cannot start other agents. Tools, providers and models per role are in `src/agents.ts`.

## Source map

| File | Hides |
|---|---|
| `src/engine.ts` | The workflow, retries, merge queue and definition of done |
| `src/store.ts` | SQLite state, immutable evidence and the hash-chained audit log |
| `src/sandbox.ts` | Process isolation, timeouts and clean environments |
| `src/agents.ts` | How to call Claude and Codex, and what their errors mean |
| `src/checktool.ts` | The builder's only two actions beyond editing files |
| `src/gates.ts` | Checks on a change itself: ownership, tampering, secrets, architecture |
| `src/verify.ts` | Running a product's own checks |
| `src/scenarios.ts`, `src/browser.ts` | Driving a product through its CLI, HTTP or a real Chrome |
| `src/schema.ts` | Every document's shape and the rules a schema cannot express |
| `src/report.ts` | Reports, traceability and effectiveness measures |
| `src/policy.ts` | Refusing factory changes without a passing benchmark |

## Where things are

- **In the product's repository:** `factory.config.json`, `docs/factory/<run>/` (spec and plan), an optional `factory.lessons.md`, and commits with `Factory-Run`, `Factory-Task` and `Requirements` trailers.
- **In `~/.factory`:** the database, hidden scenarios, transcripts, screenshots, reports and workspaces. No agent can read this.

## Terms

- **Check:** a command the product defines, such as its tests.
- **Gate:** a factory rule about the change itself.
- **Scenario:** a hidden acceptance test that uses the product from outside.
- **Red check:** proof that the new tests fail on the old code.
- **Verified:** every check, scenario and the review passed on one exact commit.
