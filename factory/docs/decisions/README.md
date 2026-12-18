# Decisions

Each is reversible unless it says otherwise. Evidence is in [research](../research.md).

## 1. A plain TypeScript program with SQLite, not a workflow service

One person runs this on one Mac. Temporal, a queue or an agent framework would add a service to operate and solve no problem we have. SQLite gives atomic state and survives `kill -9` (benchmark B06). Node runs TypeScript and SQLite directly, so there is no build step and `zod` is the only dependency.
**Revisit if** runs must be shared between machines.

## 2. The builder has no shell

It edits files and can call two tools: run a named check, or delete a file. This removes most ways to leak data, tamper with git or fake a result, and it needs no permission prompts.
**Cost:** the builder cannot explore with ad hoc commands or install packages itself. The first live run showed it also could not delete files, so that became a tool.

## 3. A different vendor judges the work

Codex writes the hidden scenarios from the spec before any code exists, and reviews the result. Models share blind spots with themselves. If Codex is missing or over its limit, Claude does this in a separate context, and the report says so.

## 4. Code decides, models advise

Scenarios are data that a program runs and compares. A model never decides whether something passed. Review can block but not approve. Studies in our research found model judges accepting a large share of wrong code.

## 5. The builder learns what happened, not what was expected

After a failed scenario it gets the requirement and the observed behaviour. Hiding the expectation makes special-casing harder.
**Cost:** some fixes take another round.

## 6. Hidden scenarios must behave on the old code

For an existing product, scenarios run on the starting commit first. Preserved behaviour must pass and a change must fail. This catches wrong and vacuous scenarios before any building.

## 7. Parallel only when files do not overlap, and merge one at a time

Default two tasks at once. Merged code is checked again, because two changes can each be right and still break together (benchmark B09).

## 8. macOS sandbox, no containers

Docker is not installed here, and `sandbox-exec` confines reads, writes and network without it. Apple marks the command deprecated, though it still works and other agent tools use it. GitHub's macOS runners use the same code path.
**Revisit if** Apple removes it or you need Linux.

## 9. Actions uses Claude only

OpenAI's documentation rules out ChatGPT-plan sign-ins in public repositories, and its action takes API keys. Codex stays local. The job that can write to GitHub has no model login and runs no generated code.

## 10. The factory cannot quietly weaken itself

Its version is a hash of its code, prompts and benchmarks. `factory policy` fails unless the benchmarks passed for that exact version and no gate or benchmark was removed. Accepting a version is a reviewable file change.

## 11. A new test file is always inside a task's ownership

Ownership stops a task from overwriting another's files. The first live run was rejected twice for adding a new security test. A file that did not exist belongs to nobody, so this was a false alarm. Existing tests are still protected.

## 12. You settle a review that never ends

In the first live run the reviewer found real problems in every round, then a far-fetched one, and the run failed at its limit. Later reviews now see the earlier ones, and at the limit you either accept the remaining objections or ask for another round. The report keeps the review marked as failed and shows your decision (benchmark B14).
