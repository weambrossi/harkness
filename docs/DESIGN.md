# Harkness: Design

> **Plain page, pops of colour, a friendly mascot.**
> The interface is simple: a warm off-white page with a very faint grid, white panels with big soft corners, and black pill buttons. Personality comes from **occasional pops of colour** (pastel cards, round icon chips, highlighter strokes), chunky display type, and the mascot, a little TV on a yellow tile, who lives in the sidebar header and on empty states. The **students stay the liveliest thing on screen**.

## Principles

1. **Simple first, then a pop.** Neutral surfaces, thin hairlines, generous whitespace; then one or two spots of colour per screen. Never colour everywhere.
2. **Paper underneath.** Every screen sits on a faint graph-paper grid. Content lives on plain white panels on top of it.
3. **Colour mostly means "which classroom".** Classroom colours tell classrooms (and their concepts) apart. The same palette also supplies the small decorative pops: icon chips in the sidebar and the hero highlighter.
   The one exception is mastery on the concept road, which is red, yellow or green.
4. **Seasoning, not sauce.** Highlighter strokes, colour cards, icon chips and the mascot, only in the places listed below.
5. **The class is alive. The app is calm.** Animation belongs to the students. The UI just fades.

---

## Colour

### Surfaces and ink

| Token | Light | Dark (Notion dark) | Use |
|---|---|---|---|
| `--paper` | `#FBFAF7` | `#191919` | Page background (with grid) |
| `--panel` | `#FFFFFF` | `#202020` | Content panels, cards, sidebar |
| `--panel-hover` | `#F7F6F3` | `#2A2A2A` | Hovered rows and items |
| `--ink` | `#1B2233` | `#E6E6E4` | Primary text, primary button fill |
| `--ink-muted` | `#6B7080` | `#9B9B9B` | Secondary text, labels |
| `--ink-faint` | `#A3A7B3` | `#5F5F5F` | Placeholders, disabled |
| `--line` | `#E9E8E4` | `#2F2F2F` | 1px borders and dividers |
| `--focus` | `#2F56C4` | `#7FA2FF` | Focus rings |

### Graph-paper grid
A fixed background on `--paper` with a minor and a major grid, adapted from the reference site and made fainter.

| | Light | Dark |
|---|---|---|
| Grid colour | `rgb(47 86 196)` (blue) | `rgb(255 255 255)` |
| Minor lines | 1px every **16px**, 5% opacity | 1px every 16px, 3% opacity |
| Major lines | 1px every **80px**, 9% opacity | 1px every 80px, 5% opacity |

```css
body {
  background-color: var(--paper);
  background-image:
    linear-gradient(rgb(var(--grid) / var(--grid-minor)) 1px, transparent 1px),
    linear-gradient(90deg, rgb(var(--grid) / var(--grid-minor)) 1px, transparent 1px),
    linear-gradient(rgb(var(--grid) / var(--grid-major)) 1px, transparent 1px),
    linear-gradient(90deg, rgb(var(--grid) / var(--grid-major)) 1px, transparent 1px);
  background-size: 16px 16px, 16px 16px, 80px 80px, 80px 80px;
  background-attachment: fixed;
}
```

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
- the **Up next** card on the home page, and the small status pills beside concepts to review
- the highlighter stroke under its page title (H1)
- the highlighter swipe on secondary buttons while inside that classroom
- **concept strength** in the Progress view, at three intensities of the classroom's colour: ~25% = weak, ~55% = okay, 100% = strong

**Where it never appears:** students (the avatar *is* their identity), body text, borders, large backgrounds.

Outside any classroom (home, settings), the default accent is **yellow**. Text selection is always yellow (`#FFE45C` with `--ink` text).

**Dark mode:** sticky notes keep the full colour with dark ink text (`#1B2233`). Highlighter strokes *behind light text* drop to ~35% opacity so the text stays readable.

---

## Typography

| Role | Font | Notes |
|---|---|---|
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
| Corners | `sm` 6px, `md` **12px** (inputs, rows), `lg` **20px** (panels, cards). Buttons, tabs, nav items and chips are **pills** (fully round). |
| Borders | **1px `--line`**. No heavy outlines in the interface. |
| Shadows | None by default. Popovers and menus only: `0 4px 16px rgb(0 0 0 / .08)` (dark: `/ .4`). |
| Spacing | 4px base scale: 4, 8, 12, 16, 24, 32, 48, 64 |
| Icons | **Lucide**, 16px / 1.5 stroke, `--ink-muted` |

### Colour cards (`StickyNote`)
Soft pastel tiles, like a colourful course dashboard:
- **20px** corners, no border, no resting shadow
- fill = a **45% tint** of the classroom colour over the panel (full colour in dark mode), text = `#1B2233` in both themes
- on hover the card lifts 3px with a soft shadow and leans by its seeded tilt (−1.5° to +1.5°)
- a card that isn't itself a button (`sticky-note-still`) doesn't lift

### Icon chips
Round 24px pops of palette colour behind a nav icon (sidebar: Home yellow, Activity blue). Icon ink is `#1B2233`. New classroom and the bottom row use plain `--ink` icons with no chip, so they don't read as classrooms.

### Mascot
`components/brand/mascot.tsx`, image at `public/brand/mascot.png`. A rounded yellow tile that sits still and wiggles only when hovered directly. Used in the sidebar header next to the wordmark and on empty states. Nowhere else.

---

## Stationery touches (only these)

### Highlighter stroke
A slightly irregular marker swipe behind text: an SVG or `background` band covering the lower ~60% of the text height, slightly wider than the text, with softly ragged ends.
- **H1 page titles:** a stroke under the title in the classroom colour (yellow outside classrooms). Smaller headings stay plain.
- **Secondary and text buttons:** the stroke **swipes in from left to right on hover** (~180ms).
- **Primary buttons** are solid ink pills (`--ink` fill, paper text) that lift 1px on hover.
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
The first thing on a classroom: the next concept's title and one big button, on the full classroom colour. The class peeks over its bottom edge and the files are a stack of kind icons; each opens a short menu to edit, remove or add. No sentences on the card.

### Concept road
`components/classrooms/concept-road.tsx`. Concepts are chunky round stops on a winding road, in order. Stops are coloured by mastery, the display name for concept strength, each with its own icon: **Needs work** (weak) is red with a warning triangle, **Keep practicing** (okay) is yellow with a repeat arrow, **Mastered** (strong) is green with a tick. Untaught stops stay neutral and numbered. The next stop keeps its mastery colour and adds an ink ring, a "Next" pill and a student waiting beside it. These `--mastery-*` colours are used only here; Progress keeps the classroom colour. The road stays narrow: stops are 72px wide, swing at most 71px either side of the centre line, and sit 90px apart with no line joining them. Nothing is locked. Hovering shows a small card with the mastery label and concept score; clicking, tapping or pressing Enter opens the details: summary, sessions, a button to teach it and the latest session's report. While a session is being scored its concepts say "Scoring…" and keep their last colour.

All other cards are plain white panels.

**Not used:** washi tape, margin rules, paper textures, or doodles outside the setup cards.

---

## Layout

### App shell (Notion-style)
- **Left sidebar** (`--panel`, 240px, 1px right border): Harkness wordmark, Home, the classroom list (each row has its colour tab), "+ New classroom", Activity, and a bottom row of three plain icons: profile, Settings, and the current theme (monitor, sun or moon), which opens a menu to change it. Saved students opens from a classroom's ⋯ options menu.
- **Main area:** the graph-paper page, with content in a centred white panel (max ~960px) or directly on the paper for grid views.
- **Home:** a launchpad, not a dashboard. One **Up next** card (a live session, else the next concept of the most recently taught classroom), then at most two concepts to review (weak first, then okay, lowest score first) and at most two others to teach. Each row starts a guided session. No scores, counts, trends or past sessions. The choices are made in `lib/home/plan.ts`.
- **Activity:** every past session across classrooms, newest first, in one quiet list. Each opens its report; a live one goes back to class.
- **Classroom page:** name and a "…" menu, the start card, then the concept road beside past classes and last scores. There are no tabs: Material, Concepts, Students, Past classes and Progress open from the part of the home page they belong to, each with a link back to the classroom.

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
│                    graph-paper floor                  │   │
│ ┌───────────────────────────────────────────────────┐ │   │
│ │ [portrait]  Ben                                   │ │   │  ← dialogue box
│ │ "Wait, where does the oxygen actually come from?" │ │   │
│ └───────────────────────────────────────────────────┘ │   │
└───────────────────────────────────────────────────────┴───┘
```

- **Sidebar is hidden** during a session for focus.
- **Teacher's-eye view:** you stand at the head of the table. A clean, flat drawing of an oval Harkness table sits in gentle perspective on the graph paper, with the students seated along the far end and both sides, facing you. There's no illustrated room: the graph paper *is* the room.
- **Raised hands:** the student's avatar switches to its hand-raised state and a small ✋ badge appears. Hover shows their name. Click them (or say their name) to call on them.
- **Dialogue box:** a game-style dialogue box anchored at the bottom. When a student speaks, their **portrait** pops in on the left, their name sits above the text, and the question **types out in sync with their ElevenLabs voice**. It stays until you start answering, then folds into a small **question stack** (bottom-right) that opens the full transcript.
- **Live captions:** while *you* speak, the same bottom area shows your words as a one-to-two-line caption that fades as you go. While typing, it becomes the text input.
- **Whiteboard:** a tab on the **right edge**. Clicking it slides the Excalidraw whiteboard over about two-thirds of the screen. The class shrinks to a strip of mini avatars so raised hands stay visible. Esc or clicking the class closes it.
- **Top bar:** classroom name (with a small colour tab), current concept (Guided mode), timer, and end session. When the timer hits 0 it reads "Time's up: no new questions" and the end button becomes primary.

---

## Students (avatars)

Students are the fun, lively part of the app.

### Styles
Four avatar styles, which **can be mixed in one classroom**, plus uploaded photos:

| Style | Look | How it's made |
|---|---|---|
| **Blob** | Flat, bold geometric shapes with simple faces | SVG in code, with separate eye and mouth layers. **Ships first.** |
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

## Motion

| Element | Motion |
|---|---|
| Interface | Quick fades and slides, 120–180ms ease-out. No bounce, no scale-pop. |
| Highlighter hover | Left-to-right swipe, 180ms |
| Sticky note hover | Straighten tilt + lift, 150ms |
| Students: idle | Slow, gentle bob (~3s loop), offset per student so they don't move in sync |
| Students: hand raised | Arm/hand pops up with a small overshoot, then a slow wave |
| Students: state change | 150ms crossfade or face swap, with a tiny squash on Happy |
| Dialogue box | Slides up 200ms, portrait pops in, text types out in time with the voice |

**`prefers-reduced-motion`:** all student loops stop, hand raises appear without the pop, text appears instantly, and highlighter swipes become instant fills.

---

## Theming

- **Light** (default) and **dark** (Notion dark), following the **system setting** by default, with a theme menu in the sidebar.
- All colours are CSS variables (tokens above), mapped to Tailwind and shadcn/ui theme variables, so no component hard-codes a colour.

## Reference

- Grid paper and highlighter palette adapted from the stylesheet of [Jadual](https://haziqlucii.github.io/jadual-site/) (blue grid on paper, highlighter colours `#FFE45C`, `#FF94C2`, `#8EC5FF`, `#9FE8C8`, `#FFB070`).
- Interface feel: Notion.
- Avatar styles: flat geometric blob characters, hand-drawn crayon creatures, 2D low-poly chibi, PS1-style low-poly 3D.
