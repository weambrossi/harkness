# Working on the factory

Read [docs/architecture.md](docs/architecture.md) first. This file only lists what is easy to get wrong.

- Run `npm run verify` before saying anything works. It runs types, tests, the docs check, every benchmark, the sabotage tests and the policy check.
- Control flow and pass/fail decisions are code. Never ask a model whether a check passed.
- `unverified()` in `src/engine.ts` is the only definition of done. Do not add a second path to "verified".
- The builder must never see a scenario's expectation. Only `observed` text may reach its prompt.
- Agents get no shell. To let the builder do something new, add a narrow tool in `src/checktool.ts`.
- Changing a gate, prompt or benchmark changes the factory's version. Run `factory bench`, then `factory policy --accept`, and say why in the commit.
- A new safeguard needs a benchmark that fails without it, plus an entry in `bench/mutants.ts`.
- TypeScript runs directly in Node: erasable syntax only, `.ts` in imports, no build step. `zod` is the only dependency; keep it that way.
- Set `FACTORY_HOME` to a temporary folder when experimenting, so real runs in `~/.factory` stay clean.
