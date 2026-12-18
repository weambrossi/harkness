# Move entry-to-text formatting from src/cli.ts into src/core as formatEntry (re2e8db)

**verified** at stage package. Verified. Review the report, then run `factory release`.

Request: Refactor: move how an entry is turned into text (used by `add` and `list`) out of src/cli.ts into src/core so it can be unit tested. Behaviour must not change.

- Started 2026-12-18T05:45:00.775Z; last change 2026-12-18T05:48:36.637Z
- Commit fba54c7909d3; branch factory/re2e8db; started from 5fd9336091c7
- 6 agent calls, 3m 30s of agent time, $0.30 at API list prices (a plan login is not billed this; Codex reports no cost)
- 0 round(s) of fixes after acceptance or review
- Builder: claude. Evaluator and reviewer: codex

## Checks on the final commit

| Check | Result | Time |
|---|---|---|
| test | passed | 1.1s |
| architecture | passed | 0.0s |
| red | skipped | 0.0s |

## Hidden acceptance scenarios

| Check | Result | Time |
|---|---|---|
| S1 | passed | 0.1s |
| S2 | passed | 0.2s |
| S3 | passed | 0.4s |
| S4 | passed | 0.1s |
| S5 | passed | 0.1s |
| S6 | passed | 0.3s |
| S7 | passed | 0.1s |
| S8 | passed | 0.2s |
| S9 | passed | 0.4s |
| S10 | passed | 0.4s |
| S11 | passed | 0.2s |
| S12 | passed | 0.2s |

## Review

**dependency audit: skipped**

No dependency changes.

**review: passed**

minor · test/cli.test.ts:9 The CLI tests create temporary ledger directories without registering cleanup.

## Traceability

| Requirement | Criterion → scenarios | Tasks → commits | Developer tests |
|---|---|---|---|
| R1 src/core/ledger.ts exports a pure function formatEntry(entry: Entry): string that returns  | R1.1 → S1 passed, S12 passed<br>R1.2 → S1 passed, S6 passed, S12 passed<br>R1.3 → S4 passed, S6 passed, S12 passed<br>R1.4 → S7 passed, S8 passed | T1 10c86ba8 | test/cli.test.ts<br>test/ledger.test.ts |
| R2 The `add` and `list` commands in src/cli.ts use formatEntry. Their output, exit codes and  | R2.1 → S1 passed, S12 passed<br>R2.2 → S2 passed<br>R2.3 → S3 passed, S4 passed, S5 passed, S6 passed, S12 passed<br>R2.4 → S2 passed, S3 passed<br>R2.5 → S7 passed, S8 passed, S9 passed, S10 passed, S11 passed | T1 10c86ba8 | test/cli.test.ts<br>test/ledger.test.ts |

## Tasks

- T1 Extract formatEntry into src/core/ledger.ts and use it in the CLI: merged, 1 attempt(s)

## Failures along the way

- #1 evaluation: scenario_author output failed validation: 2 of 9 criteria are excused. Check the observable part of each with the steps available.

## Agent calls

| Role | Provider | Model | Result | Time | Tokens in / cached / out | Est. cost |
|---|---|---|---|---|---|---|
| analyst | claude | opus | ok | 29.5s | 3937 / 14199 / 3616 | $0.11 |
| scenario_author | codex | gpt-6.2-sol | ok | 57.3s | 18046 / 0 / 2725 | not reported |
| scenario_author | codex | gpt-6.2-sol | ok | 1m 1s | 7370 / 12672 / 2907 | not reported |
| planner | claude | opus | ok | 23.6s | 4871 / 21418 / 2759 | $0.10 |
| implementer T1 | claude | sonnet | ok | 25.8s | 12328 / 54053 / 3869 | $0.09 |
| reviewer | codex | gpt-6.2-sol | ok | 13.8s | 20735 / 57727 / 362 | not reported |
