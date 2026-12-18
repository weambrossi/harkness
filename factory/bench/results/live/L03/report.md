# `total <category>` should only count entries whose category matches exactly (rc95360)

**waiting** at stage build. T103 needs a decision: The concurrent-add lost-update bug is real, but the fix needs file locking or an atomic read-modify-write in src/store.ts or src/cli.ts. Those files are outside the allowed set (src/core/ledger.ts, test/ledger.test.ts, README.md), and src/core can't do I/O under the architecture rule. Allow edits to src/store.ts, and src/cli.ts if needed, to complete this.
Reply with `factory answer rc95360 "..."`.

Request: Bug: `total food` also counts entries in other categories such as `foodstuff`. It should only count the category I typed.

- Started 2026-12-18T05:40:59.482Z; last change 2026-12-18T05:45:00.580Z
- Commit 1ec18ed02eba; branch factory/rc95360; started from 77b34f9e9da6
- 12 agent calls, 3m 52s of agent time, $0.53 at API list prices (a plan login is not billed this; Codex reports no cost)
- 3 round(s) of fixes after acceptance or review
- Builder: claude. Evaluator and reviewer: codex

## Checks on the final commit

| Check | Result | Time |
|---|---|---|
| test | passed | 0.1s |
| architecture | passed | 0.0s |
| red | passed | 0.1s |

## Hidden acceptance scenarios

| Check | Result | Time |
|---|---|---|
| S1 | passed | 0.5s |
| S2 | passed | 0.5s |
| S3 | passed | 0.2s |
| S4 | passed | 0.2s |
| S5 | passed | 0.2s |
| S6 | passed | 0.3s |
| S7 | passed | 0.2s |
| S8 | passed | 0.4s |
| S9 | passed | 0.3s |
| S10 | passed | 0.1s |
| S11 | passed | 0.3s |
| S12 | passed | 0.1s |
| S13 | passed | 0.1s |
| S14 | passed | 0.1s |
| S15 | passed | 0.1s |
| S16 | passed | 0.1s |
| S17 | passed | 0.1s |

## Review

**dependency audit: skipped**

No dependency changes.

**review: failed**

blocker · src/cli.ts:11 `list` prints category text verbatim, so an embedded newline can make one stored entry appear to be two. The new parser test explicitly preserves embedded line breaks.
blocker · src/cli.ts:8 `add` reads and rewrites the entire ledger without coordinating with other CLI processes, so two successful invocations can overwrite each other's entries.
major · src/core/ledger.ts:4 Converting the amount to a JavaScript number before validation can silently round a large integer and store a different amount.

## Traceability

| Requirement | Criterion → scenarios | Tasks → commits | Developer tests |
|---|---|---|---|
| R1 `total <category>` adds up only the entries whose stored category is exactly equal to the  | R1.1 → S1 passed<br>R1.2 → S2 passed<br>R1.3 → S3 passed<br>R1.4 → S4 passed<br>R1.5 → S5 passed<br>R1.6 → S6 passed<br>R1.7 → S7 passed | T1 cb504c3a<br>T101 881dd65f<br>T102 d3407599<br>T103  | test/ledger.test.ts |
| R2 Everything else about the CLI works as before. | R2.1 → S8 passed, S9 passed<br>R2.2 → S10 passed<br>R2.3 → S11 passed<br>R2.4 → S12 passed, S13 passed, S14 passed, S15 passed, S16 passed, S17 passed | T1 cb504c3a<br>T101 881dd65f<br>T102 d3407599<br>T103  | test/ledger.test.ts |

## Tasks

- T1 Exact category matching in total: merged, 1 attempt(s)
- T101 Fix what review found, round 1: merged, 1 attempt(s)
- T102 Fix what review found, round 2: merged, 3 attempt(s)
- T103 Fix what review found, round 3: blocked, 1 attempt(s)

## Failures along the way

- #1 implementation defect (review): Review found 1 blocker(s): A category with an embedded newline breaks the specified one-line-per-entry output. Category validation trims the ends and accepts embedded newlines.
- #2 implementation defect (review): Review found 1 blocker(s): The new line-break check rejects nonblank categories that `add` previously accepted, violating R2's requirement to preserve existing CLI behavior.
- #3 gate violation (T102): Rejected by the tests_weakened gate — resolved
- #4 gate violation (T102): Rejected by the tests_weakened gate — resolved
- #5 implementation defect (review): Review found 2 blocker(s): `list` prints category text verbatim, so an embedded newline can make one stored entry appear to be two. The new parser test explicitly preserves embedded line breaks.
- #6 permission (T103): T103 is blocked: The concurrent-add lost-update bug is real, but the fix needs file locking or an atomic read-modify-write in src/store.ts or src/cli.ts. Those files are outside the allowed set (src/core/ledger.ts, test/ledger.test.ts, README.md), and src/core can't do I/O under the architecture rule. Allow edits to src/store.ts, and src/cli.ts if needed, to complete this.

## Agent calls

| Role | Provider | Model | Result | Time | Tokens in / cached / out | Est. cost |
|---|---|---|---|---|---|---|
| analyst | claude | opus | ok | 26.5s | 2986 / 14738 / 3172 | $0.09 |
| scenario_author | codex | gpt-6.2-sol | ok | 57.7s | 17848 / 0 / 2774 | not reported |
| planner | claude | opus | ok | 13.9s | 4286 / 12034 / 1503 | $0.07 |
| implementer T1 | claude | sonnet | ok | 9.5s | 5395 / 29015 / 1241 | $0.04 |
| reviewer | codex | gpt-6.2-sol | ok | 15.3s | 19124 / 35451 / 547 | not reported |
| implementer T101 | claude | sonnet | ok | 16.0s | 8976 / 43178 / 2183 | $0.06 |
| reviewer | codex | gpt-6.2-sol | ok | 11.7s | 19952 / 35805 / 361 | not reported |
| implementer T102 | claude | sonnet | ok | 13.1s | 5710 / 46749 / 1504 | $0.04 |
| implementer T102 | claude | sonnet | ok | 10.6s | 5415 / 38209 / 1054 | $0.04 |
| implementer T102 | claude | opus | ok | 15.8s | 10443 / 26112 / 1721 | $0.12 |
| reviewer | codex | gpt-6.2-sol | ok | 18.1s | 19623 / 34623 / 661 | not reported |
| implementer T103 | claude | sonnet | ok | 24.2s | 8934 / 67077 / 3182 | $0.07 |
