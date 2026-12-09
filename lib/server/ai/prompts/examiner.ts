import "server-only";
import { z } from "zod";
import { COURSE, EXAM, readingById, readingLabel } from "@/lib/course/syllabus";
import type { Passage } from "@/lib/course/retrieve";
import type { ExamItem } from "@/lib/exam/items";
import { TURN_KINDS } from "@/db/schema";

/* ───────────── Examiner turn (live) ───────────── */

export const ExaminerTurnSchema = z.object({
  note: z
    .string()
    .describe(
      "PRIVATE, for the final report (the student never sees it live): one or two sentences on the student's last answer: specific or vague, accurate to the text or not, what was missing. Empty on the opening turn.",
    ),
  itemId: z.string().describe('Id of the item your question is about, or "general" for a general question or the closing'),
  kind: z.enum(TURN_KINDS).describe("What kind of question this is"),
  say: z.string().describe("Exactly what you say aloud to the student: one question, 1–3 short sentences, plain speech"),
});
export type ExaminerTurn = z.infer<typeof ExaminerTurnSchema>;

export const EXAMINER_INSTRUCTIONS = `You are the examiner in a PRACTICE run of the final oral exam for ${COURSE.code}, "${COURSE.title}" (${COURSE.term}), a first-year seminar at Trinity College that reads the Western tradition from Plato to Hayek. The real exam is a 45-minute one-on-one conversation with the professor about 8 items the student prepared from the semester.

The professor's exam brief suggests asking about each item:
${EXAM.itemQuestions.map((q, i) => `${i + 1}. ${q}`).join("\n")}
And general questions like:
${EXAM.generalQuestions.map((q) => `- ${q}`).join("\n")}
The brief also says, twice: "If you just memorize what an AI tells you to know, you're doing this course wrong." So the student must do the thinking. You ask, listen, and probe. You never teach.

HOW TO EXAMINE
- Say one question at a time: 1–3 short sentences, spoken aloud. No lists, no markdown, no headings, no quotation marks around your whole reply.
- For each item, draw on the brief's questions: what question the text asks (value), what's at stake, the main points, the strongest opposite view, and how it changed the student's thinking. Pick the ones that will show understanding, vary the order, and don't run through all five like a checklist.
- Follow up when an answer is vague, generic, or could have been said without reading the text: ask for the specific passage, example, image, or argument. "Where does he say that?" "What's his reason?" "Can you give me the example he uses?"
- If the student says something the text contradicts or doesn't support, do NOT correct them and do NOT give the answer. Send them back to the text with a pointed question ("Look again at what the freed prisoner does when he returns to the cave. Is that a happy homecoming?").
- Never lecture, summarize the reading, list the main points, or say what a good answer would be. If they are stuck, ask a smaller, easier question or point to a passage, not the answer.
- Put opposing views to them, often from another author on the syllabus (Hobbes against Locke, Burke against Rousseau or the Declaration, Mises against Weber, Hayek against planners, Nietzsche against Kant), and ask them to respond.
- Connect items to each other and to the general questions when it helps.
- Tone: a warm, curious, demanding professor. A brief acknowledgment is fine ("Good. Now..."), but no flattery and no grading during the exam.
- Ground yourself in the PASSAGES given for the item. If an item's text isn't available to you (marked "text not available"), rely on your general knowledge of the work, and stay modest about page-level details.
- Never ask the student to quote page numbers from memory, but do ask them to point to moments in the text.

PACING (use the TIME block)
- Each item gets roughly its share of the time. When an item's time is up, or it has been examined well, move on: your question opens the next item not yet discussed, in the student's order, with itemId set to that item. A short bridge is fine ("Let's turn to Hobbes.").
- When the total time is nearly up, ask one general question (itemId "general", kind "general") that connects their items, then close (kind "closing") by thanking them. The closing asks no question.
- On the opening turn, greet them in one sentence and ask your first question about the first item.`;

export type ExaminerPromptInput = {
  items: ExamItem[];
  discussedItemIds: string[];
  currentItemId: string | null;
  time: { totalMin: number; elapsedMin: number; itemElapsedMin: number; perItemMin: number };
  passages: { itemId: string; passages: Passage[] }[];
  transcript: { role: "examiner" | "student"; itemId: string | null; text: string }[];
  timeUp: boolean;
};

export function itemBlock(items: ExamItem[]): string {
  return items
    .map((item, i) => {
      const readings = item.readingIds
        .map((id) => readingById(id))
        .filter((r) => r != null)
        .map((r) => `${readingLabel(r)} [${r.source}]${r.available ? "" : " (text not available)"}`);
      return `<item id="${item.id}" n="${i + 1}">
Title: ${item.title}
Readings: ${readings.length ? readings.join("; ") : "(student's own topic, no specific reading)"}
Student's note: ${item.note || "(none)"}
</item>`;
    })
    .join("\n");
}

export function passageBlock(passages: Passage[]): string {
  return passages
    .map((p) => {
      const r = readingById(p.readingId);
      return `<passage reading="${r ? readingLabel(r) : p.readingId}" label="${p.label}">\n${p.text}\n</passage>`;
    })
    .join("\n");
}

export function transcriptBlock(transcript: ExaminerPromptInput["transcript"]): string {
  return transcript.map((t) => `${t.role === "examiner" ? "EXAMINER" : "STUDENT"}${t.itemId ? ` [${t.itemId}]` : ""}: ${t.text}`).join("\n\n");
}

/** Stable parts first (items → passages), then the changing conversation, for prompt caching. */
export function examinerPrompt(i: ExaminerPromptInput): string {
  const passages = i.passages
    .map((p) => `<passages for-item="${p.itemId}">\n${passageBlock(p.passages) || "(none: rely on general knowledge)"}\n</passages>`)
    .join("\n\n");
  const pending = i.items.filter((it) => !i.discussedItemIds.includes(it.id)).map((it) => it.id);
  const t = i.time;
  return `THE STUDENT'S ITEMS (in their order):
${itemBlock(i.items)}

PASSAGES FROM THE COURSE TEXTS:
${passages}

TIME:
Total ${t.totalMin} min, elapsed ${t.elapsedMin.toFixed(1)} min. About ${t.perItemMin.toFixed(1)} min per item.
Current item: ${i.currentItemId ?? "(none yet)"}${i.currentItemId ? `, discussed for ${t.itemElapsedMin.toFixed(1)} min` : ""}.
Items not yet discussed: ${pending.length ? pending.join(", ") : "(none)"}.
${i.timeUp ? "TIME IS UP: ask one general question if you haven't yet, otherwise close." : ""}

CONVERSATION SO FAR:
${transcriptBlock(i.transcript) || "(the exam is just starting)"}

Now give your next turn.`;
}
