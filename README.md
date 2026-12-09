# Harkness · FYSM 168

**Practise the oral final by talking it through.**

A practice tool for one class: FYSM 168, *The Great Conversations* (Fall 2026). For the final oral exam, students "prepare 8 items from the semester". Here they pick those 8 items from the syllabus (or write their own), then sit a mock oral exam with an AI examiner that has read the course: the Sourcebook, the Wootton selections, the founding documents, and public-domain texts. The examiner asks the exam brief's questions (why the item matters, what's at stake, the main points, the opposite view, how it changed you), follows up on vague answers, and sends students back to the text. It doesn't lecture or hand out answers. Afterwards, students get feedback per item with passages to reread and questions to think about.

> "If you just memorize what an AI tells you to know, you're doing this course wrong." The exam brief

## How it works

1. **Join:** first name + the class passcode. No accounts; a signed cookie remembers the browser.
2. **My 8 items:** pick readings from the syllabus, combine readings into a theme, or add your own topic, plus an optional note on your angle.
3. **Practise:** choose items and a length (15/30/45 min). Answer by voice (Chrome/Edge) or typing.
4. **Feedback:** per item: what worked, where it got thin, passages to go back to, questions to think about.

## The course corpus

The course texts are copyrighted, so they are **never committed**. `course/syllabus.json` (committed) lists every reading with its date, source and page ranges. The builder cuts those pages out of the course folder, OCRs scanned pages with macOS Vision, and writes `course-data/corpus.json` (gitignored):

```bash
python3 -I scripts/course/build_corpus.py                 # course folder: ~/Desktop/TRINCOLL/FYSM
python3 -I scripts/course/build_corpus.py /path/to/FYSM   # or pass it
```

Needs `pymupdf` and Xcode command-line tools (`swiftc`, for OCR). OCR results are cached in `course-data/ocr-cache/`. Public-domain texts (KJV Genesis, Exodus, Luke–Acts; Plato's *Meno*; Hutchins, *The Great Conversation* chs. 1, 2, 4, 8) live in `course-data/sources/`.

The corpus is ~2.8M characters (~700k tokens), too much to send on every turn. Each examiner turn gets the ~16k characters most relevant to the current item and the conversation so far (`lib/course/retrieve.ts`).

**Not in the library** (the examiner uses general knowledge): the *Great Tradition* selections, Montesquieu (not in the Wootton edition in the folder), Davidovich, Shakespeare day, and the rhetoric videos. Add a PDF to the folder, give the reading a `sources` entry in `course/syllabus.json`, and rebuild.

Note: the syllabus cites Wootton page numbers from a newer edition than the folder's 1996 PDF. The builder maps them (PDF page = printed page + 13), and `syllabus.json` records which ranges were used.

## Running it locally

Requires Node 20+.

```bash
npm install
cp .env.example .env.local   # add OPENROUTER_API_KEY; leave CLASS_PASSCODE empty locally
python3 -I scripts/course/build_corpus.py
npm run dev
```

`AI_MOCK=1 npm run dev` runs everything on canned responses, no key needed.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm test` | Unit and integration tests (mock model) |
| `npm run typecheck` · `npm run lint` | Types and lint |
| `npm run build` | Production build, then a scan that fails if a secret reached the browser bundle |
| `npm run db:generate` · `npm run db:migrate` | New migration from `db/schema.ts` · apply migrations |
| `npm run cost` | Latency and token use per AI job, from `data/ai-calls.jsonl` |

## Hosting for the class

The app keeps its database in SQLite on disk, so it needs a host with a persistent volume (e.g. Fly.io, Railway, Render), not a serverless platform. Run **one** instance.

- `Dockerfile` builds a standalone server and copies in `course-data/corpus.json` (build the corpus first). The database lives in `/data`.
- `fly.toml` is a Fly.io starting point: set a unique `app` name, create a volume called `fysm_data`, and set the secrets.
- Required secrets: `OPENROUTER_API_KEY`, `CLASS_PASSCODE`, `SESSION_SECRET` (`openssl rand -base64 32`). Optional: `ELEVENLABS_API_KEY` + `EXAMINER_VOICE_ID` for a spoken examiner, and `MAX_EXAMS_PER_STUDENT_PER_DAY` / `MAX_EXAMS_PER_DAY` (defaults 8 and 150) to cap spending.
- Nothing serves the course texts themselves: students only see short passage labels in their feedback.
