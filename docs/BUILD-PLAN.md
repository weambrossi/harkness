# Build Plan (v1)

Each milestone is a **vertical slice**: something you can open in the browser and use at the end of it. The order is chosen so the riskiest part, the live classroom loop, is proven early with typed text, before voice and polish are added.

See [SPEC.md](SPEC.md) for what each feature does.

---

## M0 · Project setup
- Next.js (App Router) + TypeScript + Tailwind + shadcn/ui
- Drizzle + SQLite, first migration
- `.env.local` for `OPENROUTER_API_KEY`, `ELEVENLABS_API_KEY`, plus `.env.example`
- Model config file (fast and strong model names)
- A server-only module for model calls, so keys never reach the browser

**Done when:** `npm run dev` shows a home page, and a test server route returns a reply from OpenRouter.

## M1 · Classrooms and material
- Create, rename, and delete classrooms
- Upload material: PDF, docx, pptx, txt/md, and code files (images come in M7)
- Extract text and store it per classroom

**Done when:** you can create "Database Fundamentals", upload a PDF and a code file, and see the extracted text.

## M2 · Concept list
- Strong model extracts concepts and subtopics from the classroom's material
- Editable list: add, remove, rename, reorder
- Re-running after new uploads merges new concepts without wiping edits

**Done when:** uploading material produces a concept list you can edit, and adding a second PDF merges new concepts in.

## M3 · Students
- About 6 preset students (name, avatar, persona, knowledge level, voice ID)
- Add students to a classroom, customize them, upload a photo avatar, save custom students
- Strong model writes a **student brief** per student per classroom

**Done when:** a classroom has 4 students around a static Harkness table, each with a visible brief (debug view).

## M4 · Live session, text only ⚠️ riskiest
- Session setup: mode (Guided/Open), timer (5/10/15), concept picker with a suggested count
- Classroom screen: table, transcript, text input, timer, current concept (Guided)
- After each message, one fast-model call decides hand raises
- Raised hands, calling on a student by click, student asks a question, teacher answers
- Live judgment of whether the answer resolved the question; follow-ups at the next break
- Hinting at mistakes without giving the answer
- Hands go down after 45 seconds. At timer zero, no new hands. Teacher ends the session.
- Every event is saved to the database (the scoring input)

**Done when:** you can teach a 5-minute Guided session by typing, and it *feels* like a class: hands go up at sensible moments and students hint at mistakes.

## M5 · Scoring and report
- Strong model scores accuracy, coverage (Guided and Open rules), resolving confusion, and clarity
- Report: overall score, metric breakdown, per-question scores, gaps, and mistakes, linked to the material

**Done when:** ending a session shows a report whose gaps and mistakes match what actually happened.

## M6 · Voice
- Teacher speech-to-text with the Web Speech API: pause detection triggers the class review
- Calling on a student by saying their name
- Student questions spoken through ElevenLabs (server route that streams audio), text shown alongside
- Voice picker on student settings

**Done when:** you can run a whole session hands-free.

## M7 · Whiteboard, outline, and images
- Excalidraw whiteboard panel in the classroom
- Outline upload / display
- Image and handwritten-note material through a vision model

**Done when:** you can draw while teaching, and a photo of notes becomes part of the material.

## M8 · Progress
- Classroom progress view: concepts taught (X of N), strong/okay/weak per concept, per-metric trend lines
- Session history list that opens past reports

**Done when:** after 3 sessions, the progress view shows which concepts are weak.

---

## After v1
- **v1.1:** find material online
- Bring-your-own-key, accounts, Supabase, hosting
- Desktop/native wrapper
- Students see the whiteboard
