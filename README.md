# Harkness

**Learn material by teaching it.**

Harkness is a study app built on the protégé effect: if you can teach something, you understand it. You upload your study material, open a classroom, and teach it out loud (or by typing) to a table of AI students. They listen, raise their hands, and ask questions, from basic clarifications to probing follow-ups. At the end of the session you get a score showing how well you understood and explained the material.

The name comes from the [Harkness table](https://en.wikipedia.org/wiki/Harkness_table), an oval table where a small group learns through discussion instead of lecture.

## How it works

1. **Add material:** upload PDFs, slides, docs, images, or notes.
2. **Create a classroom:** pick or customize the AI students at the table.
3. **Teach:** explain the topic by voice or text, using the whiteboard and your outline.
4. **Field questions:** students raise their hands at random and you answer them.
5. **Get scored:** see a breakdown of what you explained well and where you were weak.

## Running it

Requires Node 20+. Runs locally only (`localhost`).

```bash
npm install
cp .env.example .env.local   # then add OPENROUTER_API_KEY (and ELEVENLABS_API_KEY for voices)
npm run dev
```

Open http://localhost:3000. The SQLite database (`data/harkness.db`) is created and migrated on first run; uploads and AI call logs also live in `data/` (gitignored).

- **No keys yet?** `AI_MOCK=1 npm run dev` runs the whole app on canned model responses.
- **Check OpenRouter:** http://localhost:3000/api/dev/ping (dev only).
- **Debug views:** add `?debug=1` to a classroom's Students tab (student briefs) or to a live session (what each class review decided).
- **Voice:** teacher speech uses the browser's Web Speech API (best in Chrome or Edge). Click the mic in the session's top bar.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm test` | Unit and integration tests (mock model) |
| `npm run typecheck` · `npm run lint` | Types and lint |
| `npm run build` | Production build, then a scan that fails if an API key reached the browser bundle |
| `npm run db:generate` · `npm run db:migrate` | New migration from `db/schema.ts` · apply migrations |
| `npm run eval:hints` | Do students hint at mistakes without giving the answer? (needs a key) |
| `npm run eval:scoring` | Does scoring find planted mistakes and gaps? (needs a key) |
| `npm run cost` | Latency and token use per AI job, from `data/ai-calls.jsonl` |

## Docs

- [docs/SPEC.md](docs/SPEC.md): product spec
- [docs/DESIGN.md](docs/DESIGN.md): visual design and aesthetic
- [docs/BUILD-PLAN.md](docs/BUILD-PLAN.md): v1 milestones
- [docs/TASKS.md](docs/TASKS.md): task breakdown, data model, AI pipeline, state machine
- [docs/GLOSSARY.md](docs/GLOSSARY.md): shared vocabulary
- [docs/OPEN-QUESTIONS.md](docs/OPEN-QUESTIONS.md): decisions still to be made (the app ships interim behaviour for each)
