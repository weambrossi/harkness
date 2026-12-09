import "server-only";
import { COURSE, EXAM } from "@/lib/course/syllabus";
import type { Passage } from "@/lib/course/retrieve";
import type { ExamItem } from "@/lib/exam/items";
import { itemBlock, passageBlock, transcriptBlock, type ExaminerPromptInput } from "./examiner";

export const REPORT_INSTRUCTIONS = `You write feedback after a PRACTICE run of the final oral exam for ${COURSE.code}, "${COURSE.title}". A first-year student talked with an AI examiner about items they prepared from the semester's readings.

The exam brief asks, for each item:
${EXAM.itemQuestions.map((q, i) => `${i + 1}. ${q}`).join("\n")}
and warns: "If you just memorize what an AI tells you to know, you're doing this course wrong."

So your feedback must help them think and go back to the texts. It must not hand them answers to memorize:
- Judge only from what the STUDENT said, checked against the PASSAGES. The examiner's private notes can help but are not proof.
- Strengths and gaps are specific: quote or closely paraphrase the student. Say where they were vague, generic, inaccurate to the text, or couldn't answer. Describe a gap without filling it in ("You didn't say what Socrates' reason is for refusing to escape"), never with the answer ("Socrates refuses because...").
- "reread" cites passages by the exact label shown in the passages (e.g. "Sourcebook p. 3", "Wootton p. 315", "Genesis 3"), with a reason pointing at what to look for, not what it says.
- Questions to think about are open and in the spirit of the exam, not quiz questions with one right answer.
- Rate each item: strong (specific, accurate, handled the opposite view, has their own view), okay (mostly right but thin or generic in places), weak (vague, inaccurate, or stuck), not_reached (never discussed).
- Write to the student as "you". Be honest and encouraging, briefly. Plain words.`;

export function reportPrompt(i: {
  items: ExamItem[];
  passages: { itemId: string; passages: Passage[] }[];
  transcript: ExaminerPromptInput["transcript"];
  notes: { itemId: string | null; note: string }[];
  minutes: number;
  elapsedMin: number;
}): string {
  const passages = i.passages
    .map((p) => `<passages for-item="${p.itemId}">\n${passageBlock(p.passages) || "(none: text not available)"}\n</passages>`)
    .join("\n\n");
  const notes = i.notes.filter((n) => n.note.trim()).map((n) => `- [${n.itemId ?? "general"}] ${n.note}`);
  return `THE STUDENT'S ITEMS:
${itemBlock(i.items)}

PASSAGES:
${passages}

The practice exam was set for ${i.minutes} minutes and ran ${i.elapsedMin.toFixed(0)}.

EXAMINER'S PRIVATE NOTES:
${notes.join("\n") || "(none)"}

TRANSCRIPT:
${transcriptBlock(i.transcript)}

Write the feedback. Include every item, using its id.`;
}
