# Harkness: Product Spec

## Goal

Make it easier to study and learn material. The premise is the protégé effect: explaining a topic to someone else forces you to organize and fill the gaps in your own understanding. Harkness gives the learner an audience to teach, and that audience pushes back with questions.

## Roles

| Role | Who | Notes |
|---|---|---|
| **Teacher** | The person using the app (a real student) | Teaches the material in order to learn it. |
| **Students** | AI agents | Listen to the teacher, ask questions, and react. |

Harkness is single-player. Everything runs for one user, and there are no other humans in the classroom. The score measures the teacher's **understanding of the material**, not presentation polish.

## Session flow

```
Create classroom ──► Upload material ──► Review concept list
                                               │
                        ┌──────────────────────┘
                        ▼
  Start session: pick mode (Guided / Open), timer (5/10/15 min), concepts
                        │
                        ▼
  Teach by voice or text, with the whiteboard ◄──┐
                        │                        │
     students raise hands → teacher calls on → answers
                        │
          timer hits 0: no new hands, teacher ends when ready
                        │
                        ▼
              Session report ──► Classroom progress
```

---

## 1. Classrooms and material

- A **classroom** is a subject space (e.g. "Database Fundamentals"). It **owns its material**: all the PDFs, docs, slides, images, notes, and code that belong to it.
- A user can have **many classrooms**.
- Material can be **added to a classroom later**. New concepts are merged into the concept list without wiping the teacher's edits.

### Material types
- **v1:** PDFs, slides, docs, images, handwritten or typed notes, and code / plain text.
- **v1.1:** finding material online. The user enters a topic, Harkness suggests a few candidate sources, and the user approves which ones to use.

### Concept list
After upload, a strong model pulls out the material's **key concepts**, each with its subtopics. The teacher can **edit** the list: add, remove, rename, and reorder. All scoring and progress use the edited list.

---

## 2. Students

- AI agents seated at the Harkness table. **3–5 by default**, and more are allowed.
- Each student is customizable:

| Setting | Notes |
|---|---|
| **Name** | Shown at the table. Also how the teacher calls on them by voice. |
| **Avatar** | One of four styles (Blob, Crayon, Chibi, Low-poly 3D) or **upload any photo**. Styles can be mixed in a class. See [DESIGN.md](DESIGN.md#students-avatars). |
| **Persona** | Personality and questioning style (curious, skeptic, confused, overachiever, quiet…). |
| **Knowledge level** | Separate slider (beginner → advanced), independent of persona, so a *beginner skeptic* is possible. |
| **Voice** | Chosen from a list of ElevenLabs voices. |

- **Preset students** ship with the app, so new users can start a class in one click. Users can save their own students and reuse them across classrooms.

| Preset | Persona | Level | Notes |
|---|---|---|---|
| **Ana** | curious | 40 | Loves real-world examples and asks how ideas connect. |
| **Ben** | skeptic | 60 | Wants proof and counterexamples. |
| **Cleo** | confused | 15 | New to the subject; lost when jargon isn't explained. |
| **Dev** | overachiever | 85 | Read ahead; pushes on edge cases and "why". |
| **Eli** | quiet | 50 | Speaks rarely, but notices when something doesn't add up. |
| **Fay** | curious | 25 | Asks "what if" and tries ideas on new cases. |

- **Default class** ("start a class in one click"): **Ana, Ben, Cleo, and Dev**. Shapes and voices live in `db/seed/presets.ts`.

### What students know
- Questions come **from the classroom's material**, scaled to the student's knowledge level. Students may ask general-knowledge questions **as long as they stay on topic**.
- The material is the **source of truth**. The teacher's statements are checked against it.
- Each student gets a **student brief**, written once by a strong model, describing what they know and what they're confused about.

---

## 3. Sessions

### Starting a session
The teacher picks:
1. **Mode:** Guided or Open.
2. **Timer:** **5, 10, or 15 minutes**.
3. **Concepts** (Guided): choose which concepts this session covers (e.g. concepts 1, 3, and 7). Harkness **suggests a realistic number** for the chosen timer, but the teacher can pick any set.
4. **Class energy:** how readily students raise their hands. Default **Engaged**.

| Energy | Feel | Max hands up | New hands per review | Questions per student |
|---|---|---|---|---|
| **Focused** | A calm room; hands mostly when something is off | 2 | 1 | up to 4 |
| **Engaged** | A healthy back-and-forth | 3 | 2 | no cap |
| **Buzzing** | An eager class; hands even at quiet pauses | 4 | 2 | no cap |

Follow-ups don't count toward the per-student cap. Exact weights live in `lib/session/tuning.ts`.

### Modes

| Mode | How it works |
|---|---|
| **Guided** | Walks through the chosen concepts like a **study guide**, topic by topic, with the current topic shown on screen. |
| **Open** | No set structure. The teacher just talks, and students ask questions based on what's being said. Students still know all the classroom's material. |

### Moving between concepts (Guided)
- The teacher can always step to the next or previous concept from the top bar.
- When the class review thinks the current concept is done, Harkness **suggests moving on** ("Move on to *X*?"). The teacher confirms with **Move on** or by saying **"next concept"** / "let's move on", or waves it off with **Not yet**. Harkness never moves on by itself.

### Timer and ending
- When the timer hits **0**, **no new hands go up**. Everything already in play stays: hands that are up can still be called on (until their 45 seconds run out), parked questions come back, and queued follow-ups are still asked.
- The teacher can keep talking and **ends the session whenever they're ready**. There's no second timer.
- The report is generated when the teacher ends the session.

### Leaving a session
- Closing the tab doesn't end the session. Reopening it **resumes** where the teacher left off.
- A live session **untouched for 24 hours** is ended and scored automatically the next time Harkness sees it (opening the session or the session history).

### The classroom screen
Kept simple; see [DESIGN.md](DESIGN.md#classroom-screen-live-session) for the layout.
- A **teacher's-eye view** of a Harkness table with the students seated around it.
- Questions appear in a **dialogue box** at the bottom with the student's portrait, read aloud and typed out. The same area shows **live captions** of the teacher's speech.
- A **whiteboard** that slides in from the right edge (a visual aid for the teacher only; students can't see it).
- A top bar with the **current concept** (Guided mode) and the **timer**.
- A collapsible question stack that opens the full transcript.

---

## 4. Live interaction

### Teaching input
- The teacher can **speak or type**.
- **Teacher's voice:** recorded in the browser and transcribed by Whisper through OpenRouter, with live captions refreshed about every second. The class starts reviewing from the captions, so hands can go up as soon as the teacher pauses.
- **Students' voices:** **ElevenLabs** text-to-speech, with each student's chosen voice and the text always shown alongside.

### When students raise their hands
After each **pause** in the teacher's speech (or each typed message), the class reviews what was just said and decides whether anyone raises a hand, who, and what they'll ask. Hands go up at **random moments**, more often when the teacher:
- said something **wrong**
- said something **unclear**
- **skipped** something the material covers
- reached a **natural pause** or the end of a topic

### Calling on students
- A raised hand stays up until the teacher **calls on** that student, either by **clicking** them or by **saying their name**.
- If the teacher ignores a hand for **45 seconds**, it **goes down quietly**. The student doesn't interrupt.

### Parking a question
- After calling on a student, the teacher can **park** the question instead of answering: **Come back to it**, or say "let's come back to that".
- The student raises the same question again at the **next natural break** (no hand up, nobody being answered, at least 20 seconds later). Parking it again is allowed.
- A parked question never answered counts as **unresolved** (score 0).

### Hinting at mistakes
When the teacher says something wrong, students **hint** that something is off and nudge the teacher in the right direction. They **never give the answer** and never flatly correct. The teacher has to find the mistake.

### Follow-ups
Answers are judged **in real time**. If a student is still confused after an answer, that student comes back with a **follow-up at the next natural break**, asked from a different angle. Confusion still open at the end appears in the report.

---

## 5. Scoring

| Metric | Measures | Weight |
|---|---|---|
| **Accuracy** | Did the teacher say anything wrong, compared with the material? | 30% |
| **Coverage** | How completely the in-scope concepts were explained (see below). | 25% |
| **Resolving confusion** | Did each answer actually resolve the student's question in the moment? Every question the teacher was asked counts with its score (unanswered or parked-and-never-answered scores 0). Each **ignored hand** (went down without being called on) counts as **half** an unresolved question. If no hand ever went up, this metric is left out and the others are reweighted. | 30% |
| **Clarity** | Could a student at that knowledge level follow along? | 15% |

### Coverage by mode
- **Guided:** scored against the concepts chosen for the session, including their subtopics.
- **Open:** scored against the concepts the teacher **actually touched**, *plus the related subtopics inside those concepts* that weren't explained. Example: teaching supply and demand without covering price elasticity loses coverage, because elasticity sits inside that topic. Concepts the teacher never touched don't count against them.

### Score scale
- All scores (overall, per metric, per question) are shown as a **number from 0 to 100**.

### Session report
- Overall score and per-metric breakdown.
- **Every question asked**: who asked it, the teacher's answer, a **score per question**, and what could have been clearer.
- **Gaps**: what wasn't explained ("you never explained X"), linked to the source material.
- **Mistakes**: statements that contradicted the material.

### Classroom progress
Each classroom has a progress view across all its sessions:
- **Progress through the concept list** (e.g. 9 of 15 concepts taught).
- **Strength per concept** (strong, okay, weak), based on how well each was explained and how well questions about it were answered. Across sessions it's a **recency-weighted average**: the latest session counts most and each older one half as much. **Strong ≥ 70, okay ≥ 45, weak below.** Concepts never taught show as "not taught", not weak.
- **Score trends** per metric over time.

---

## 6. Platform and infrastructure

### Platform
- A **web app** first. It may be wrapped later as a desktop or native (Swift) app.
- **v1 runs locally only** (`localhost`). No deployment, auth, or usage limits.

### AI provider
- **For now:** all model calls use the project owner's **OpenRouter** key.
- **Later:** users bring their own key.
- The OpenRouter and ElevenLabs keys stay **server-side** (`.env.local`, used only from server code). They are never sent to the browser.

### Model tiers
Strong models do the one-time work that has to be right. Fast, cheap models do the live work.

| Job | Tier | When it runs |
|---|---|---|
| Pull key concepts and subtopics from material | **Strong** (e.g. Claude Sonnet/Opus) | At upload |
| Write each **student brief** | **Strong** | When a classroom or its students change |
| Decide hand raises and write student questions | **Fast** (e.g. Claude Haiku) | Live, after each pause |
| Judge whether an answer resolved the question | **Fast** | Live, after each answer |
| Final scoring, report, and concept strength | **Strong** | At session end |

Model names are set in config so they can be swapped.

### Data storage
- **v1:** **SQLite** on the local machine.
- **Later:** **Supabase** (Postgres) when it needs to scale or sync.

### Stack

| Concern | Choice | Why |
|---|---|---|
| App framework | **Next.js** (App Router) + **TypeScript** | One repo for UI and server. Route handlers hold the API keys. |
| Styling / UI | **Tailwind CSS** + **shadcn/ui** | Fast to build, components you own. |
| Database | **SQLite** via **Drizzle ORM** | Drizzle also supports Postgres, so moving to Supabase is a config change. |
| LLM calls | **Vercel AI SDK** + **OpenRouter** provider | Streaming, structured output, any OpenRouter model. |
| Teacher speech-to-text | **Whisper** via OpenRouter | Live captions re-send the sentence so far, so a class uses several times its length in audio. |
| Student voices | **ElevenLabs** TTS via server routes | A voice per student. |
| Whiteboard | **Excalidraw** | Open source (MIT), embeds in React. |
| Material parsing | PDF text extraction. Office parsers for slides and docs. Vision model for images and handwriting. Code and text read as-is. | Turns every upload into text for the students and grader. |

---

## Roadmap

| Version | Adds |
|---|---|
| **v1** | Everything above, local only. |
| **v1.1** | Finding material online. |
| **Later** | Bring-your-own-key, accounts, Supabase, hosting, desktop or native wrapper. |
| **Far out** | Students can see the whiteboard (vision model). |

## Out of scope

- Multiplayer or real human classmates
- Accounts, auth, cloud sync, and usage limits in v1
- Native desktop or mobile builds in v1
