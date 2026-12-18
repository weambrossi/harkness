# Harkness: Design

> **A cosy pixel library, with everything you read on clean parchment.**
> The app is set in an isometric library: warm timber, brick walls, red carpet, lamplight, and little students walking, reading and sitting down. The scenery stays **behind** the work. Words sit on flat parchment in timber frames, in colours checked for contrast.

## Principles

1. **Scenery behind, words on paper.** Never set text straight onto the library. It goes on a sheet, a panel or a label.
2. **One pixel size.** Scenery, road and coins are drawn on one grid, `--px` (3px, or 2px below 60rem). Square corners, hard edges, no blurs or gradients in the interface.
3. **Colour mostly means "which classroom".** The one exception is mastery on the concept road, which is red, yellow or green.
4. **Day and night.** Light mode is the library by day; dark mode is the same room by lamplight.
5. **The class is alive. The app is calm.** Animation belongs to the students. While you teach, the room itself keeps still.

---

## Colour

### Surfaces and ink

| Token | Day | Night | Use |
|---|---|---|---|
| `--paper` | `#F8EACA` | `#2B1B24` | Page sheet, road labels, start card |
| `--panel` | `#FFFAEC` | `#38242E` | Panels, menus, sidebar, inputs |
| `--panel-hover` | `#F6E5BD` | `#4A303A` | Hovered rows and items |
| `--ink` | `#3A2318` | `#FDEBC8` | Primary text |
| `--ink-muted` | `#73513C` | `#D3B394` | Secondary text, labels |
| `--ink-faint` | `#80603F` | `#BD9D88` | Counts, sources, placeholders |
| `--line` | `#E2C796` | `#5F4142` | Dividers, input borders |
| `--frame` | `#8A5230` | `#B57F43` | Timber frames |
| `--focus` | `#2F56C4` | `#8EC5FF` | Focus rings |
| `--danger` | `#B02F2A` | `#FF8F82` | Errors and deleting |

Every text colour is at least 4.5:1 on all three surfaces. Check again if you change one.

### Classroom palette (the only accents)
Each classroom picks **one** colour when it's created: one of these eight base swatches, or any colour from the labelled **Custom colour** control (stored as `#rrggbb`). On dark custom colours (WCAG luminance under 0.28), colour cards switch to full-strength colour with white text, and the title highlighter softens to 35% so dark ink stays readable.

| Name | Hex |
|---|---|
| Yellow | `#FFE45C` |
| Pink | `#FF94C2` |
| Blue | `#8EC5FF` |
| Mint | `#9FE8C8` |
| Orange | `#FFB070` |
| Lavender | `#C6A8FF` |
| Coral | `#FF9F8A` |
| Sage | `#B5CF84` |

**Where the classroom colour appears:**
- the colour tab next to the classroom in the sidebar
- the **Up next** card on the home page, and the small status tags beside concepts to review
- the highlighter stroke under its page title (H1)
- the highlighter swipe on secondary buttons while inside that classroom
- **concept strength** in the Progress view, at three intensities of the classroom's colour: ~25% = weak, ~55% = okay, 100% = strong

**Where it never appears:** students (the avatar *is* their identity), body text, borders, large backgrounds.

Outside any classroom (home, settings), the default accent is **yellow**. Text selection is always yellow (`#FFE45C` with dark ink).

**Dark mode:** sticky notes keep the full colour with dark ink text (`#2E1C14`). Highlighter strokes *behind light text* drop to ~35% opacity so the text stays readable.

---

## Typography

| Role | Font | Notes |
|---|---|---|
| Anything you read | **DM Sans**, 400 / 500 / 600 | Summaries, questions, lists, captions, inputs. |
| Headings, buttons, navigation, labels | **Jersey 10** (`font-display`) | A pixel face that stays legible. One weight; never fake a bold or tighten the tracking. |

Jersey looks small for its size, so its sizes run larger. Don't set sentences in it.

| Style | Size / line height | Font |
|---|---|---|
| Display | 58 / 54 (phones 42 / 42) | Jersey |
| H1 | 44 / 44 (phones 36 / 36) | Jersey |
| H2 | 28 / 30 | Jersey |
| H3 | 22 / 24 | Jersey |
| Label (buttons, nav) | 20 / 22 | Jersey |
| Body | 16 / 25 | DM Sans |
| Small | 14 / 21 | DM Sans |

---|---|---|
| Interface (everything by default) | **DM Sans**, 400 / 500 / 600 | Friendly geometric sans. |
| Headings and display | **Bricolage Grotesque**, 600 / 700, tight tracking | Chunky, characterful headlines. |

Bricolage (`font-display`) is used for the wordmark, H1/H2, the home headline, classroom titles, empty-state headlines and the session score. Everything else is DM Sans.

| Style | Size / line height | Weight |
|---|---|---|
| Display | 48 / 52, −0.03em | 700 |
| H1 | 34 / 40, −0.025em | 700 |
| H2 | 21 / 28, −0.015em | 600 |
| H3 | 16 / 24 | 600 |
| Body | 15 / 24 | 400 |
| Small | 13 / 20 | 400 |
| Label | 12 / 16, uppercase, +0.06em tracking | 500 |

---

## Shape, borders, and elevation

| | Value |
|---|---|
| Corners | Square. All radius tokens are 0. |
| Frames | `pixel-frame`: 3px of `--frame` with notched corners, for panels, buttons and cards. Inputs use a 3px `--line` border. |
| Shadows | Floating things only (`pixel-pop`): the frame plus a hard 6px drop. No blur. |
| Spacing | 4px base scale: 4, 8, 12, 16, 24, 32, 48, 64 |
| Icons | **Lucide**, 16px / 1.5 stroke, `--ink-muted` |

### Colour cards (`StickyNote`)
Flat pastel cards:
- a timber frame and square corners
- fill = a **70% tint** of the classroom colour (full colour at night), dark ink in both themes
- on hover the card lifts 3px
- a card that isn't itself a button (`sticky-note-still`) doesn't lift

### Icon chips
Square 24px pops of palette colour behind a nav icon (sidebar: Home yellow, Activity blue). Icon ink is dark. New classroom and the bottom row use plain `--ink` icons with no chip, so they don't read as classrooms.

### Mascot
`components/brand/mascot.tsx`, image at `public/brand/mascot.png`. A yellow tile that sits still and wiggles only when hovered directly. Used in the sidebar header next to the wordmark and on empty states. Nowhere else.

---

## Stationery touches (only these)

### Highlighter stroke
A flat band of colour behind the lower half of the text, slightly wider than it, with stepped pixel ends.
- **H1 page titles:** a stroke under the title in the classroom colour (yellow outside classrooms). Smaller headings stay plain.
- **Secondary and text buttons:** the stroke **swipes in from left to right on hover** (~180ms).
- **Primary buttons** are yellow with dark ink in a timber frame. They lift on hover and press down. On a colour card, where yellow could vanish, they're dark (`variant="dark"`).
- **The home headline** highlights one word ("teach?").

### Colour cards
Used as **choice cards**:
- the **Up next** card on the home page, in its classroom's colour
- the **Guided / Open mode choice** when starting a session

- the **setup cards** on a new classroom (below)

### Marker check
`components/stationery/marker-check.tsx`. A wobbly hand-drawn checkbox ticked with a fat marker. **Never green**: black ink on colour cards, `--ink` elsewhere. Used on the setup cards and the student picker.

### Setup cards
Three colour cards on a new classroom (yellow, blue, pink): a marker check, one small piece of art and a title, with no body text. Each to-do card is one big button: material opens "What are you teaching?" (files or a link), students opens "Who's in your class?". While the cards show, the page below never repeats the same request. Art is a black line doodle (`components/stationery/doodles.tsx`) or the blobs themselves.

### Start card
The first thing on a classroom: the next concept's title and one big button, on parchment edged in the classroom colour. The class peeks over its bottom edge and the files are a stack of kind icons; each opens a short menu to edit, remove or add. No sentences on the card.

### Concept road
`components/classrooms/concept-road.tsx`. Concepts are thick coins on a red carpet that zigzags through the library, in order. Stops are coloured by mastery, the display name for concept strength, each with its own icon: **Needs work** (weak) is red with a warning triangle, **Keep practicing** (okay) is yellow with a repeat arrow, **Mastered** (strong) is green with a tick. Untaught stops are cream and numbered. The next stop keeps its mastery colour and adds an ink ring, a "Next" tag and a student waiting beside it. These `--mastery-*` colours are used only here; Progress keeps the classroom colour.

Stops sit 44 art pixels either side of the centre line and 44 apart going down, so each leg runs along the isometric floorboards (`lib/classrooms/road.ts`). Labels sit outside the bend, and inside it on narrow screens. Nothing is locked. Hovering shows a small card with the mastery label and concept score; clicking, tapping or pressing Enter opens the details: summary, sessions, a button to teach it and the latest session's report. While a session is being scored its concepts say "Scoring…" and keep their last colour.

### The library
`lib/library/` draws everything in code; `components/library/library-canvas.tsx` puts it on a page. It's decorative: hidden from screen readers and never clickable.

- **A classroom's home page** is the library itself, with the road laid through it.
- **Every other page** is one sheet (max 960px) over the library, which shows at the sides on wide screens (80rem and up).
- **The live classroom** is the same floor and furniture with nobody else about, and it doesn't move.
- Students walk to shelves, pick up books and sit at tables. They walk round furniture, coins and labels.
- It draws only what's on screen, about 18 times a second, and stops when the tab is hidden.

All other cards are plain `--panel` panels.

**Not used:** washi tape, margin rules, or doodles outside the setup cards.

---

## Layout

### App shell (Notion-style)
- **Left sidebar** (`--panel`, 246px with a 6px timber edge): Harkness wordmark, Home, the classroom list (each row has its colour tab), "+ New classroom", Activity, and a bottom row of three plain icons: profile, Settings, and the current theme (monitor, sun or moon), which opens a menu to change it. Saved students opens from a classroom's ⋯ options menu.
- **Main area:** a parchment sheet over the library (see "The library").
- **Home:** a launchpad, not a dashboard. One **Up next** card (a live session, else the next concept of the most recently taught classroom), then at most two concepts to review (weak first, then okay, lowest score first) and at most two others to teach. Each row starts a guided session. No scores, counts, trends or past sessions. The choices are made in `lib/home/plan.ts`.
- **Activity:** every past session across classrooms, newest first, in one quiet list. Each opens its report; a live one goes back to class.
- **Classroom page:** name and a "…" menu, the start card with past classes and last scores beside it, then the concept road. On narrower screens the two notes follow the road. There are no tabs: Material, Concepts, Students, Past classes and Progress open from the part of the home page they belong to, each with a link back to the classroom.

- **A file's page** is split by reader: **Outline** (the default: one overview, then a title, a sentence and 2–4 short points per topic), **Agent JSON** (the full structured notes the AI works from) and **Original text**. Never show raw extracted text by default.
- **While a file is being read**, its row shows a live log: each topic as it's written, with its pages and summary.

### Classroom screen (live session)
Deliberately simple: **see the students, see their hands, hear and read their questions, keep teaching.**

```
┌───────────────────────────────────────────────────────────┐
│  Bio Unit 3  ·  Concept 2/4: Light reactions   ⏱ 07:42  ✕ │  ← slim top bar
├───────────────────────────────────────────────────────┬───┤
│                                                       │ W │
│        (Ana)    (Ben)  ✋   (Cleo)    (Dev)            │ h │
│      ╭───────────────────────────────────────╮        │ i │  ← whiteboard tab
│     (Eli)                                (Fay)        │ t │    (right edge)
│      ╰───────────────────────────────────────╯        │ e │
│                      library floor                    │   │
│ ┌───────────────────────────────────────────────────┐ │   │
│ │ [portrait]  Ben                                   │ │   │  ← dialogue box
│ │ "Wait, where does the oxygen actually come from?" │ │   │
│ └───────────────────────────────────────────────────┘ │   │
└───────────────────────────────────────────────────────┴───┘
```

- **Sidebar is hidden** during a session for focus.
- **Teacher's-eye view:** you stand at the head of the table. An oval wooden Harkness table sits on a round red rug on the library floor, with the students along the far end and both sides, facing you. Captions and status lines always get a panel behind them.
- **Raised hands:** the student's avatar switches to its hand-raised state with a "!" emote over it (a small ✋ badge in the whiteboard strip). Hover shows their name. Click them (or say their name) to call on them.
- **Dialogue box:** a game-style dialogue box anchored at the bottom. When a student speaks, their **portrait** pops in on the left, their name sits above the text, and the question **types out in sync with their ElevenLabs voice**. **Your half sits under the question in the same box:** whose turn it is, your words as they're heard ("You, answering Dev"), then how the answer landed (thinking, got it, or still confused and about what). It closes 10 seconds later. A spoken answer is collected across pauses and sent when you stop, or with **Send now**. While you answer, everyone else at the table fades back and the input says "To Dev". The small **question stack** (bottom-right) opens the full transcript.
- **Live captions:** while *you* speak to the class, the same bottom area shows your words as they come, two lines at most, newest always in view. While typing, it becomes the text input.
- **Whiteboard:** a tab on the **right edge**. Clicking it slides the Excalidraw whiteboard over about two-thirds of the screen. The class shrinks to a strip of mini avatars so raised hands stay visible. Esc or clicking the class closes it.
- **Top bar:** classroom name (with a small colour tab), current concept (Guided mode), timer, and end session. When the timer hits 0 it reads "Time's up: no new questions" and the end button becomes primary.

---

## Students (avatars)

Students are the fun, lively part of the app.

### Styles
Four avatar styles, which **can be mixed in one classroom**, plus uploaded photos:

| Style | Look | How it's made |
|---|---|---|
| **Blob** | Pixel-art blobs with simple faces | One sprite in code (`lib/library/blob.ts`), drawn as SVG in the app and on canvas in the library. **Ships first.** |
| **Crayon** | Hand-drawn, textured little creatures | Image set per state, generated later |
| **Chibi** | Angular 2D low-poly characters with outlines | Image set per state, generated later |
| **Low-poly 3D** | PS1-era low-poly 3D characters | Pre-rendered image set per state, generated later |
| **Photo** | Any uploaded image | Fallback states (below) |

All characters are **original**. The references set the *style*; we never reuse existing game or brand characters.

Preset students come in matching sets (e.g. a Blob class), so a default class looks cohesive.

### Expression states
Every avatar has five states:

| State | When |
|---|---|
| **Idle** | Listening (default) |
| **Thinking** | The class is reviewing what you just said |
| **Hand raised** | Has a question waiting |
| **Confused** | Your answer didn't resolve their question |
| **Happy** | Your answer landed |

Blobs change state by swapping SVG face and arm parts. Image-based styles swap images. **Fallback** for a style without all five images yet, or for photos: use the idle image, plus a ✋ badge for hand raised and a small reaction bubble (… / ? / ✓) for the other states.

---

### Emotes
Pixel speech bubbles over a student's head at the table (`lib/library/emote.ts`, chosen in `lib/session/emotes.ts`). Each one comes from something that really happened in class, never decoration.

| Emote | Means |
|---|---|
| ! | Hand up |
| ? | Asking you now |
| … | Thinking about what you said |
| Heart | Your answer landed |
| Scribble | Still confused |
| Sweat drop | A bit lost, or put their hand down after being ignored |
| Note, smile | Following along (a few students after each review) |
| Hourglass | Waiting for you to come back to their question |
| Zz | Nobody has spoken for a minute |

### Grading a class
While a report is scored the class sits thinking over one changing line at a time ("Loading your responses…", "Checking Dev's confusion rate…"). Failed tries are repeated quietly; if scoring still can't finish, the page says the class is saved and gives the actual reason.

---

## Motion

| Element | Motion |
|---|---|
| Interface | Quick fades and slides, 120–180ms ease-out. No bounce, no scale-pop. |
| Highlighter hover | Left-to-right swipe, 180ms |
| Colour card hover | Lift, 120ms |
| Library students | Slow walking, in steps like any pixel art |
| Students: idle | Slow, gentle bob (~3s loop), offset per student so they don't move in sync |
| Students: hand raised | Arm/hand pops up with a small overshoot, then a slow wave |
| Students: state change | 150ms crossfade or face swap, with a tiny squash on Happy |
| Dialogue box | Slides up 200ms, portrait pops in, text types out in time with the voice |

**`prefers-reduced-motion`:** the library and all student loops stop, hand raises appear without the pop, text appears instantly, and highlighter swipes become instant fills.

---

## Theming

- **Light** (day, the default) and **dark** (night), following the **system setting** by default, with a theme menu in the sidebar.
- All colours are CSS variables (tokens above), mapped to Tailwind and shadcn/ui theme variables, so no component hard-codes a colour.

## Reference

- Highlighter palette adapted from the stylesheet of [Jadual](https://haziqlucii.github.io/jadual-site/) (highlighter colours `#FFE45C`, `#FF94C2`, `#8EC5FF`, `#9FE8C8`, `#FFB070`).
- Interface feel: cosy pixel-art games. The approved mockup is `docs/mockups/classroom/library/index.html` (isometric).
- Avatar styles: flat geometric blob characters, hand-drawn crayon creatures, 2D low-poly chibi, PS1-style low-poly 3D.
