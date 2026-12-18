# Security

## What an agent can reach

| | Builder (Claude) | Other Claude roles | Codex roles | Code an agent wrote |
|---|---|---|---|---|
| Read | Its workspace | The starting commit | Anything your account can read | Its workspace |
| Write | Its workspace | Nothing | Nothing | Its workspace |
| Shell | No | No | Read-only, no network | n/a |
| Network | Only the model service | Only the model service | Only the model service | This computer only |
| Git history, hidden scenarios, audit log | No | No | Not blocked by the factory | No |
| Keychain, environment secrets | No tool for it | No tool for it | Environment is empty | Blocked |

Claude and product code run inside a macOS sandbox built by `src/sandbox.ts`. It fails closed: on another system the factory stops rather than run without it. The scenario author and the judge start in an empty folder; the reviewer sees the finished change.

## Rules enforced by code

- **Verification cannot be edited by the work it judges.** Config, CI, lint, type and test-runner settings, agent instructions and the spec are protected.
- **Tampering is rejected:** skipped tests, lost assertions, test detection, stubs, empty catch blocks, type suppressions, secrets, symlinks, new install hooks and unapproved dependencies.
- **Evidence is append-only.** Check results and documents cannot be updated. Events form a hash chain that is verified before release.
- **You approve:** releases, deployments, dependencies in auto mode, high or critical audit findings, extra budget, accepting a reviewer's remaining objections, and any change to a hidden scenario.
- **Text in a repository is data.** Agents are told so, but the protection is that an agent fooled by it still has no shell, secrets or network.
- Transcripts and reports are scanned for credential patterns and redacted.

## Plan credentials

- Locally the factory uses your existing sign-ins and never copies them.
- The token from `claude setup-token` lasts a year and acts as you. Keep it in a GitHub environment with you as reviewer, not as a repository-wide secret.
- Do not put `~/.codex/auth.json` in GitHub. OpenAI's documentation excludes public repositories.
- This is for your own use on your own repositories. A hosted product for other people needs API keys.

## Known gaps

- `setup` runs with network access, because it installs packages. A malicious package could send out that workspace's source, but cannot read your files or sign-ins.
- Codex runs in its own read-only sandbox, which does not hide the rest of your disk.
- The gates recognise patterns. A determined agent could disguise a shortcut, which is why hidden scenarios and an independent review also exist.
- `deploy` commands come from your committed config and run with your permissions.
- Someone with your macOS account can rewrite the whole audit database. The hash chain detects partial edits, not a full rewrite.
