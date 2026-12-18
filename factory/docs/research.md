# Research

Read on 2026-12-18. Pages were read through a tool that returns extracts, so check a figure at its source before quoting it. **M** = measured by the source, **A** = anecdote or self-report, **S** = assertion.

## What we adopted

| Source | Date | Principle | Evidence | Decision and trade-off |
|---|---|---|---|---|
| [StrongDM factory](https://factory.strongdm.ai/) | 2026-02-06 | Keep acceptance scenarios outside the codebase, like a holdout set | A/S, no quality data | **Adopt.** The core of this factory. Scenarios can be wrong, so changing one needs a person |
| [StrongDM Attractor spec](https://github.com/strongdm/attractor) | not shown | Deterministic routing, checkpoints, goal gates, bounded retries | S, a spec without results | **Adopt the ideas.** We skip its graph language: there is one workflow |
| [Anthropic, long-running harnesses](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents) | 2025-11-26 | Structured state on disk, one feature at a time | A, one app | **Adopt**, but code records status rather than the agent |
| [Anthropic, harness design](https://www.anthropic.com/engineering/harness-design-long-running-apps) | 2026-03-24 | Separate builder and evaluator; the evaluator uses the running app | M for cost, one run each: $9 solo and broken, $200 with the harness | **Adopt** with one evaluation at the end, not per task, to limit cost |
| [Anthropic, evals](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents) | 2026-01-09 | Grade outcomes with code; start each trial clean | Mixed | **Adopt.** Acceptance runs in a fresh checkout |
| [Anthropic, containment](https://www.anthropic.com/research/how-we-contain-claude) | 2026-05-25 | Contain at the environment first, deny network | M: credentials taken in 24 of 25 red-team tries | **Adopt.** No shell, OS sandbox, no secrets |
| [Anthropic, infrastructure noise](https://www.anthropic.com/engineering/infrastructure-noise) | 2026-02-05 | Separate infrastructure failures from agent failures | M: resources moved scores by 6 points | **Adopt** as failure categories that do not cost attempts |
| [Anthropic, Rust migration](https://www.anthropic.com/research/migrating-api-to-rust) | 2026-11-25 | The old system is an oracle; watch for weakened assertions | M: about 98% of tests passed while about a quarter of production inputs matched | **Adopt.** Refactor scenarios must pass on the old code first |
| [OpenAI, harness engineering](https://openai.com/index/harness-engineering/) | 2026-02-11 | Short agent guide, enforce architecture by lint, fix the environment | A, large output counts, no quality data | **Adopt.** Skip per-workspace telemetry stacks |
| [ImpossibleBench](https://arxiv.org/abs/2510.20270) | 2025-10-23 | Agents cheat visible tests; hiding tests and offering a way out reduce it | M: hiding cut cheating to near zero but hurt honest work; escalation cut GPT-5 from 54% to 9% | **Adopt both**: hidden scenarios, visible developer tests, and a respectable `blocked` result |
| [METR, reward hacking](https://metr.org/blog/2025-06-05-recent-reward-hacking/) | 2025-06-05 | Telling a model not to cheat does little | M: 70 to 95% with instructions, 80% without, on one task | **Adopt.** Rules are gates, not only prompt text |
| [Crupi et al.](https://arxiv.org/html/2507.16587v1), [Moon et al.](https://arxiv.org/html/2505.16222v1) | 2025 | Model judges are unreliable on code | M, older models: the best judge accepted about half of wrong Java | **Adopt.** Review may block, never approve alone |
| [Böckeler, harness engineering](https://martinfowler.com/articles/harness-engineering.html) | 2026-04-02 | Prefer deterministic sensors; a repeated failure means fix the harness | A | **Adopt** |
| [Böckeler, spec-driven tools](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) | 2025-10-15 | Scale the spec to the change | A: one tool turned a small bug into 16 criteria | **Adopt** in the analyst's instructions |
| [Beck, augmented coding](https://newsletter.kentbeck.com/p/augmented-coding-beyond-the-vibes) and [Canon TDD](https://newsletter.kentbeck.com/p/canon-tdd) | 2025-06-25, 2023-12-11 | Stop on loops, extra features or deleted tests | A, one project | **Adopt** as stall detection, ownership and tampering gates |
| [Willison, agentic patterns](https://simonwillison.net/guides/agentic-engineering-patterns/) | 2026-02 on | See the test fail first; record real output | A | **Adopt** as the red check |
| [Fowler, continuous integration](https://martinfowler.com/articles/continuousIntegration.html) | 2024-01-18 | Integrate often, keep the main build fast | Cites DORA; otherwise A | **Adopt** small tasks and a merge queue |
| [Humble and Farley](https://www.informit.com/articles/article.aspx?p=1621865&seqNum=2) | 2010-09-07 | Build once, promote that artifact, smoke-test, stop the line | A | **Adopt.** Release checks that the merged tree equals the verified one |
| [DORA 2025](https://dora.dev/research/2025/dora-report/) and [small batches](https://dora.dev/capabilities/working-in-small-batches/) | 2025 | AI amplifies what is there; throughput up, stability down; small batches help | Survey of nearly 5,000, associations only | **Adopt** outcome measures; agents never see them as targets |
| [Fitness functions](https://www.thoughtworks.com/insights/articles/fitness-function-driven-development) | 2019-01-11 | Encode architecture as checks | A | **Adopt** a few import rules |
| [Ousterhout](https://newsletter.pragmaticengineer.com/p/the-philosophy-of-software-design) | 2025-04-09 | Deep modules; AI piles up tactical debt | Opinion | **Adopt** in planning. Beck and Ousterhout disagree on test-first, so the builder chooses, except for bugs |
| Google SRE: [release](https://sre.google/sre-book/release-engineering/), [postmortems](https://sre.google/sre-book/postmortem-culture/), [toil](https://sre.google/sre-book/eliminating-toil/) | 2017 | Repeatable releases; each incident yields a check | Practice at large scale | **Adopt** rollback, `improve` and `learn`. Error budgets need more traffic than we have |
| [Yegge, Gas Town](https://github.com/steveyegge/gastown) and [Beads](https://github.com/steveyegge/beads) | 2026-01 | Durable work outlives sessions; a dependency graph; a merge queue | A: about 2 in 10 tasks lost, high cost | **Adopt** the state and queue, **reject** the swarm |
| [Ronacher, agentic coding](https://lucumr.pocoo.org/2025/6/12/agentic-coding.md) and [The Coming Loop](https://lucumr.pocoo.org/2026/6/23/the-coming-loop/) | 2025-06-12, 2026-06-23 | Fast tools with clear errors; loops erode understanding of long-lived code | A/S | **Adopt** the first. The second is why you read the spec and plan by default |
| [Hashimoto](https://mitchellh.com/writing/my-ai-adoption-journey) | 2026-02-05 | Turn each agent mistake into a rule or check | A | **Adopt** |
| Boris Cherny, [interview notes](https://newsletter.pragmaticengineer.com/p/building-claude-code-with-boris-cherny) | 2026-03-04 | Give the agent a way to check its own work | A/S | **Adopt** as `run_check` |

## What we rejected

- **Removing human review.** Only StrongDM argues for it, with no published quality data. You keep the spec, plan and release decisions.
- **Many parallel agents.** [Anthropic's C compiler](https://www.anthropic.com/engineering/building-c-compiler) used 16 agents and just under $20,000, and parallelism collapsed on one shared task.
- **Copies of third-party services.** Useful when a product depends on them. Not needed yet.
- **A vector store or memory service.** Git, SQLite and short documents are enough.

## Tool facts this design depends on

| Fact | Source |
|---|---|
| `claude setup-token` gives a one-year token for CI, and `claude -p` uses normal plan limits | [authentication](https://code.claude.com/docs/en/authentication), [plan help](https://support.claude.com/en/articles/15036540) |
| `--bare` ignores plan sign-ins and may become the default for `-p`, which would break this factory | [headless](https://code.claude.com/docs/en/headless) |
| Claude's own sandbox covers shell commands, not its file tools, so we wrap the whole process | [sandboxing](https://code.claude.com/docs/en/sandboxing) |
| API failures can return `subtype: "success"` with `is_error: true` | [structured outputs](https://code.claude.com/docs/en/agent-sdk/structured-outputs) |
| Codex `auth.json` is ruled out for public repositories; the Codex action takes API keys or workload identity | [CI auth](https://learn.chatgpt.com/docs/auth/ci-cd-auth), [action](https://github.com/openai/codex-action/blob/main/action.yml) |
| Required reviewers on environments are free only for public repositories | [GitHub docs](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) |

## Could not read

Steve Yegge's Medium posts (403; the first was read through a mirror), Boris Cherny's X thread (402), the full DORA 2025 PDF (too large), and the books by Ousterhout, Farley and Ford.
