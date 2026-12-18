# Flat expense splitter: people, equal-split expenses, balances and the fewest settle-up payments (rf51c0a)

**failed** at stage review. Still not acceptable after 3 round(s) of fixes. See `factory report rf51c0a`; give guidance with `factory answer rf51c0a "..."`.

Request: A small web app to track who owes whom in a shared flat. Add people, add an expense (who paid, amount, what for) split equally between chosen people, see each person's balance, and see the fewest payments that settle everything. Data must survive a restart.

- Started 2026-12-18T05:15:51.020Z; last change 2026-12-18T05:36:10.661Z
- Commit 842997a20598; branch factory/rf51c0a; started from f177bf189cbc
- 15 agent calls, 18m 56s of agent time, $1.56 at API list prices (a plan login is not billed this; Codex reports no cost)
- 3 round(s) of fixes after acceptance or review
- Builder: claude. Evaluator and reviewer: codex

## Checks on the final commit

| Check | Result | Time |
|---|---|---|
| test | passed | 0.6s |
| architecture | passed | 0.0s |
| red | skipped | 0.0s |

## Hidden acceptance scenarios

| Check | Result | Time |
|---|---|---|
| S1 | passed | 0.6s |
| S2 | passed | 2.7s |

## Review

**dependency audit: skipped**

No dependency changes.

**review: failed**

blocker · public/index.html:87 The amount field rejects positive decimals without a leading zero, contrary to R6.3 and R6.4.
blocker · src/store/store.ts:85 Two server processes using the same DATA_DIR can each acknowledge a write and silently overwrite the other's data. Atomic rename protects the file from partial writes, but each process writes its own cached snapshot.
major · src/http/server.ts:102 URL parsing can route an unknown request target to a valid endpoint, violating R7.2.
major · src/http/server.ts:63 The request decoder silently replaces invalid UTF-8 before JSON validation, allowing malformed JSON to change stored data.
major · src/http/server.ts:40 The body limit rejects expense requests that satisfy the specified field validation and deduplication rules.
major · public/index.html:220 A successful expense request clears edits made while the request was pending, because the amount and description fields remain editable during submission.
minor · test/api.test.ts:174 The streamed-body test skips its status and body assertions on every client error.

## Traceability

| Requirement | Criterion → scenarios | Tasks → commits | Developer tests |
|---|---|---|---|
| R1 People can be added and listed. | R1.1 → S1 passed<br>R1.2 → S1 passed<br>R1.3 → S1 passed<br>R1.4 → S1 passed<br>R1.5 → S1 passed | T2 e58d151a<br>T102 899fe07b<br>T103 3941dab9 | test/api.test.ts<br>test/persistence.test.ts<br>test/ui.test.ts |
| R2 Expenses can be recorded with an equal split between the chosen people, and listed. | R2.1 → S1 passed<br>R2.2 → S1 passed<br>R2.3 → S1 passed<br>R2.4 → S1 passed<br>R2.5 → S1 passed<br>R2.6 → S1 passed<br>R2.7 → S1 passed | T1 a0c6de7e<br>T2 e58d151a<br>T102 899fe07b<br>T103 3941dab9 | test/ledger.test.ts<br>test/api.test.ts<br>test/persistence.test.ts<br>test/ui.test.ts |
| R3 Each person's balance is shown. | R3.1 → S1 passed<br>R3.2 → S1 passed<br>R3.3 → S1 passed | T1 a0c6de7e<br>T2 e58d151a<br>T102 899fe07b<br>T103 3941dab9 | test/ledger.test.ts<br>test/api.test.ts<br>test/persistence.test.ts<br>test/ui.test.ts |
| R4 Return the fewest payments that settle all balances. | R4.1 → S1 passed<br>R4.2 → S1 passed<br>R4.3 → S1 passed<br>R4.4 → S1 passed<br>R4.5 → S1 passed | T1 a0c6de7e<br>T2 e58d151a<br>T102 899fe07b<br>T103 3941dab9 | test/ledger.test.ts<br>test/api.test.ts<br>test/persistence.test.ts<br>test/ui.test.ts |
| R5 Data survives a restart. | R5.1 → S1 passed<br>R5.2 → S1 passed<br>R5.3 → not covered: Restart verifies durability after successful writes. The steps lack disk observation at response time and a way to interrupt an in-progress write or observe its temporary file and rename.<br>R5.4 → not covered: The harness provides no specified way to place a corrupt file in the HTTP server's data directory and capture that server's startup exit code and stderr. The run step invokes the product CLI and offers no server launch or environment override. | T2 e58d151a<br>T102 899fe07b<br>T103 3941dab9 | test/api.test.ts<br>test/persistence.test.ts<br>test/ui.test.ts |
| R6 A web page at / lets people use every feature. | R6.1 → S2 passed<br>R6.2 → S2 passed<br>R6.3 → S2 passed<br>R6.4 → S2 passed<br>R6.5 → S2 passed<br>R6.6 → S2 passed<br>R6.7 → S2 passed<br>R6.8 → S2 passed | T3 55e5671c<br>T101 fbc68ba2<br>T102 899fe07b<br>T103 3941dab9 | test/ui.test.ts<br>test/api.test.ts |
| R7 Errors at the HTTP level are consistent. | R7.1 → S1 passed<br>R7.2 → S1 passed<br>R7.3 → not covered: HTTP steps can parse the response body as JSON, but their headers field sets request headers and cannot assert the response Content-Type. | T2 e58d151a<br>T102 899fe07b<br>T103 3941dab9 | test/api.test.ts<br>test/persistence.test.ts<br>test/ui.test.ts |

## Tasks

- T1 Core ledger: shares, balances, minimum settlements: merged, 1 attempt(s)
- T2 Persistent store, JSON API and server entry: merged, 1 attempt(s)
- T3 Web UI: merged, 1 attempt(s)
- T101 Fix what acceptance found, round 1: merged, 1 attempt(s)
- T102 Fix what review found, round 2: merged, 3 attempt(s)
- T103 Fix what review found, round 3: merged, 1 attempt(s)

## Failures along the way

- #1 evaluation: scenario_author output failed validation: Include negative or boundary scenarios.
- #2 implementation defect (acceptance): 1 acceptance scenario(s) and 0 check(s) failed
- #3 implementation defect (review): Review found 2 blocker(s): The mutation routes accept JSON sent as a browser-simple content type and perform no origin check. This lets an unrelated origin write to the ledger wherever the browser permits the connection to the app.
- #4 gate violation (T102): Rejected by the ownership gate — resolved
- #5 gate violation (T102): Rejected by the ownership gate — resolved
- #6 implementation defect (review): Review found 1 blocker(s): The expense form remains submittable while its POST is pending. Each submission appends a separate expense, and the app has no way to remove an accidental duplicate.
- #7 implementation defect (review): Review found 2 blocker(s): The amount field rejects positive decimals without a leading zero, contrary to R6.3 and R6.4.

## Agent calls

| Role | Provider | Model | Result | Time | Tokens in / cached / out | Est. cost |
|---|---|---|---|---|---|---|
| analyst | claude | opus | ok | 1m 3s | 5119 / 0 / 7303 | $0.19 |
| scenario_author | codex | gpt-6.2-sol | ok | 2m 17s | 19860 / 0 / 6721 | not reported |
| scenario_author | codex | gpt-6.2-sol | ok | 9m 6s | 193 / 26124 / 6531 | not reported |
| planner | claude | opus | ok | 1m 4s | 11234 / 11049 / 7157 | $0.24 |
| implementer T1 | claude | sonnet | ok | 30.3s | 16539 / 41389 / 5303 | $0.12 |
| implementer T2 | claude | sonnet | ok | 47.7s | 19841 / 86847 / 8931 | $0.18 |
| implementer T3 | claude | sonnet | ok | 29.4s | 13075 / 66988 / 4920 | $0.11 |
| implementer T101 | claude | sonnet | ok | 13.0s | 11474 / 55166 / 1478 | $0.07 |
| reviewer | codex | gpt-6.2-sol | ok | 19.5s | 30161 / 0 / 808 | not reported |
| implementer T102 | claude | sonnet | ok | 30.6s | 16289 / 97016 / 4308 | $0.12 |
| implementer T102 | claude | sonnet | ok | 22.7s | 15150 / 79238 / 2985 | $0.10 |
| implementer T102 | claude | opus | ok | 1m 6s | 23679 / 139292 / 7786 | $0.37 |
| reviewer | codex | gpt-6.2-sol | ok | 22.6s | 32270 / 31820 / 923 | not reported |
| implementer T103 | claude | sonnet | ok | 13.7s | 11725 / 39550 / 1925 | $0.07 |
| reviewer | codex | gpt-6.2-sol | ok | 30.0s | 32978 / 64505 / 1199 | not reported |
