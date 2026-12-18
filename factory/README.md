# Software factory

Describe software. Get it built, then checked by a different AI against tests the builder never sees. Nothing counts as done unless code has recorded the evidence.

It runs on your own plans: **Claude Max** specifies, plans and builds; **Codex (ChatGPT Plus)** writes the hidden acceptance scenarios and reviews the code.

## Set up

Needs a Mac, Node 23.6+, git, Claude Code (signed in), and Chrome for web apps. Codex is optional; the one inside the ChatGPT app works.

```bash
npm ci                                                  # in the repository root
ln -s "$PWD/factory/bin/factory" ~/.local/bin/factory   # any folder on your PATH
factory doctor --live                                   # tools, sign-ins and sandbox
```

## Build something

```bash
mkdir my-app && cd my-app && factory init
factory new "A web app to track who owes whom in a shared flat"
factory plan      # you have read the spec; write the hidden scenarios and the plan
factory run       # you have read the plan; build, verify and review
factory release   # merge the verified commit into your branch
```

`factory new --auto "..."` skips the two reading stops. It still stops for contradictions, new dependencies, budget and release.

For an existing repository, `factory init` writes `factory.config.json` with the checks it finds. Read it, commit it, then run `factory verify`.

## Day to day

| I want to | Command |
|---|---|
| See what is running and what needs me | `factory status` |
| Watch an agent work | `factory inspect <run> live` |
| Answer a question or unstick a run | `factory answer <run> "..."` |
| Change my mind about the spec | `factory revise <run> "..."` |
| Continue after a crash, reboot or usage limit | `factory resume` |
| See the evidence and cost | `factory report <run>` |
| See how well the factory is doing | `factory report` |
| Undo a release | `factory rollback <run> "why"` |

Exit codes: 0 done, 1 failed, 3 waiting for you or paused.

## GitHub Actions

- [CI](../.github/workflows/ci.yml) runs on every pull request: the app's checks, the factory's tests, every scripted benchmark and the sabotage tests. It uses no model and no secret.
- [Factory run](../.github/workflows/factory-run.yml) builds one request and opens a draft pull request. Start it from the Actions tab.

To enable Factory run:

1. Run `claude setup-token` and save the token as the secret `CLAUDE_CODE_OAUTH_TOKEN` in a GitHub environment named `factory`. Add yourself as a required reviewer there.
2. In Settings → Actions → General, allow GitHub Actions to create pull requests.

Actions uses Claude for every role. OpenAI's documentation rules out ChatGPT-plan sign-ins for public repositories, and this one is public. For a Codex check of such a pull request, run the factory on your Mac.

## More

[Architecture](docs/architecture.md) · [Testing and benchmarks](docs/testing.md) · [Security](docs/security.md) · [Runbook](docs/runbook.md) · [Limits and roadmap](docs/roadmap.md) · [Research](docs/research.md) · [Decisions](docs/decisions/README.md)
