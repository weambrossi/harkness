# Runbook

Start with `factory status`. It says what each run needs.

| You see | Do |
|---|---|
| WAITING, review the specification or plan | Read it, then `factory plan <run>` or `factory run <run>` |
| WAITING, with a question | `factory answer <run> "..."` |
| WAITING, needs approval | `factory approve <id>` or `factory reject <id>`, then `factory resume <run>` |
| WAITING, the starting revision already fails | Fix the product's own checks, commit, start a new run |
| WAITING, a hidden scenario may be wrong | Compare it with the spec. Approve only if the spec says so |
| WAITING, the reviewer still objects | Approve to accept the problems as known, or `factory answer <run> "..."` for more fixes |
| PAUSED, usage limit | Wait for the reset, then `factory resume <run>` |
| PAUSED, setup failed | Check the network or registry, then resume |
| PAUSED, interrupted | `factory resume <run>` |
| FAILED | Read `factory report <run>`, then `factory answer <run> "guidance"` for a fresh set of attempts, or cancel |
| RUNNING but the process is gone | `factory resume <run>` takes over |
| "already being driven by process N" | Another terminal has it. Look with `factory inspect <run> live` |

## Debugging

- `factory inspect <run> failures` shows the evidence behind each failure.
- `factory inspect <run> calls` lists each agent call with its transcript file.
- `factory inspect <run> events` is the audit log. `factory audit` checks that it is intact.
- Screenshots and reports are in `~/.factory/runs/<run>/`.

## Release, deploy, roll back

`factory release <run>` merges into the branch you started from. If that branch has moved, the factory merges it in, asks you to verify the combination, and releases nothing yet.

To deploy, add this to `factory.config.json` and run `factory release <run> --deploy`:

```json
"deploy": { "command": "./deploy.sh", "smoke": "./smoke.sh", "rollback": "./undo.sh" }
```

Each command gets `RELEASE_SHA`. If deployment or the smoke test fails, the factory runs the rollback and reverts the merge. `factory rollback <run> "why"` does the same later.

## A defect got through

1. `factory new --bug --escaped <old run> "what is wrong"`. The fix needs a test that fails on the old code, and its scenarios join the regression set.
2. `factory improve` proposes what would have caught it. `factory learn "..."` records a lesson for this product's agents.

## When behaviour changes on purpose

Scenarios from earlier releases keep running. If one is now wrong: `factory retire <run> <old run>/S3 "why"`.

## Disk and backup

Released runs remove their workspaces; others keep them until `factory cancel`. Back up `~/.factory/factory.db` to keep history. `~/.factory/cache` is safe to delete.
