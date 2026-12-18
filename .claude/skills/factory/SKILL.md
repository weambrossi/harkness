---
name: factory
description: Build, change or fix software through the software factory (spec, hidden acceptance tests, isolated build, independent review). Use when the user asks to run the factory, build something with the factory, or check on a factory run.
---

The factory is the command-line tool at `factory/bin/factory` in this repository. Run `factory help` for its commands and read `factory/docs/runbook.md` when a run needs something.

1. In the product's folder, run `factory new "<the user's request in their words>"`. For a new folder run `factory init` first.
2. Show the user the specification in a few lines: what it will do, what it will not, and its assumptions. Ask whether it is right.
3. After they agree, run `factory plan <run>`. Summarise the tasks, new dependencies, and any criteria that will not be independently checked. Ask again.
4. After they agree, run `factory run <run>` in the background. It can take from a few minutes to an hour.
5. Report from `factory report <run>`: what passed, what failed, what was not checked. Never call a run finished unless its status is verified.

Accepting a spec or plan, `approve`, `reject`, `retire`, `release` and `rollback` are the user's decisions. Run them only after the user says so for that specific item; `--yes` is for passing on that answer. Never read `~/.factory` to tell a builder about hidden scenarios.
