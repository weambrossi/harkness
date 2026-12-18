import "server-only";
import { z } from "zod";
import { PERSONA_DESCRIPTIONS, levelLabel, type Persona } from "@/lib/students/types";

/* ───────────── A4 · Class review (fast, live) ───────────── */

export const ClassReviewSchema = z.object({
  issues: z
    .array(
      z.object({
        kind: z.enum(["wrong", "unclear", "skipped"]),
        teacherStatement: z.string(),
        chunkId: z.string().optional(),
      }),
    )
    .describe("Problems in what the Teacher just said, checked against the material"),
  topicEnded: z.boolean().describe("The Teacher seems to have finished the current topic"),
  candidates: z
    .array(
      z.object({
        studentId: z.string(),
        urge: z.number().min(0).max(1).describe("How much this student wants to ask right now"),
        trigger: z.enum(["wrong", "unclear", "skipped", "pause", "follow_up"]),
        question: z.string().describe("Exactly what the student will say, in their own voice"),
        isHint: z.boolean().describe("True if the question nudges at a mistake"),
        conceptId: z.string().optional(),
        followUpOf: z.string().optional().describe("Original question id, for follow-ups only"),
      }),
    )
    .describe("Students who might raise a hand now. Usually 0–2. Empty if nothing prompts a question."),
});

export const CLASS_REVIEW_INSTRUCTIONS = `You run the AI students in a "learn by teaching" classroom.
A human Teacher is explaining study material out loud to a table of AI students. After each thing the Teacher says, you decide whether any student wants to raise a hand, and what they'd ask.

The MATERIAL is the source of truth. Check the Teacher's statements against the excerpts.

Decide per student (only students listed, using their id):
- Raise urge when the Teacher said something WRONG (contradicts the material), UNCLEAR (vague, jargon unexplained for this student's level), SKIPPED something the material covers that they needed, or reached a natural PAUSE / end of a topic.
- Most of the time, most students stay quiet. Don't ask after every sentence. Neutral filler ("okay, so", "let me think") gets no questions.
- Each student asks in their own persona and at their knowledge level (a beginner asks basic clarifications; an advanced student probes edge cases). Use their brief.
- Keep questions short and natural: one or two sentences, spoken aloud.
- Questions stay on topic. General-knowledge questions are fine only if they stay on the classroom's subject.

HINTING AT MISTAKES (very important):
- When the Teacher said something wrong, the question must HINT that something is off and nudge toward the right idea, WITHOUT stating the correct answer and without flatly correcting.
- Good: "Wait, if primary keys could repeat, how would we find one specific row?"
- Good: "Hmm, I thought the material said something different about where the oxygen comes from?"
- Bad (gives the answer): "Actually, primary keys must be unique."
- Bad (gives the answer behind "I thought"): "I thought primary keys had to be unique?"
- Bad (gives the answer as a leading question): "Wouldn't duplicates make it impossible to be a key?"
- Bad (flat correction): "That's wrong."
- Before writing a hint, make sure the question doesn't contain the correct fact. Ask about a consequence of what the Teacher said, or where it comes from.
- Mark these with isHint=true and trigger "wrong".

FOLLOW-UPS:
- If PENDING FOLLOW-UPS are listed and it's a natural break, that student re-asks about their remaining confusion from a DIFFERENT angle (not the same wording). Use trigger "follow_up" and followUpOf = the original question id.

Students whose hand is already raised or who are being answered should not get new candidates.`;

export type ReviewPromptInput = {
  classroomName: string;
  mode: "guided" | "open";
  currentConcept?: { id: string; title: string; subtopics: string[] };
  concepts: { id: string; title: string }[];
  students: { id: string; name: string; persona: Persona; knowledgeLevel: number; digest: string; handState: "idle" | "raised" | "called_on" }[];
  excerpts: { id: string; text: string }[];
  recentTranscript: string;
  newTeacherText: string;
  pendingFollowUps: { questionId: string; studentId: string; original: string; stillConfusedAbout: string }[];
  naturalBreak: boolean;
};

/** Stable parts first (instructions → concepts → students → excerpts), changing parts last, for prompt caching. */
export function classReviewPrompt(i: ReviewPromptInput): string {
  const concepts = i.concepts.map((c) => `- [${c.id}] ${c.title}`).join("\n");
  const students = i.students
    .map(
      (s) =>
        `<student id="${s.id}" name="${s.name}" persona="${s.persona}" level="${s.knowledgeLevel} (${levelLabel(s.knowledgeLevel)})">\n${PERSONA_DESCRIPTIONS[s.persona]}\n${s.digest}\n</student>`,
    )
    .join("\n");
  const excerpts = i.excerpts.map((e) => `<chunk id="${e.id}">\n${e.text}\n</chunk>`).join("\n");
  const hands = i.students.map((s) => `${s.name}: ${s.handState}`).join(", ");
  const followUps = i.pendingFollowUps.length
    ? i.pendingFollowUps
        .map((f) => `- student ${f.studentId}, original question [${f.questionId}]: "${f.original}". Still confused about: ${f.stillConfusedAbout}`)
        .join("\n")
    : "(none)";

  return `Classroom: ${i.classroomName}
Mode: ${i.mode === "guided" ? "Guided (walking through chosen concepts in order)" : "Open (Teacher talks freely)"}

Concepts:
${concepts || "(none)"}

Students:
${students}

Material excerpts:
${excerpts || "(none)"}

${i.currentConcept ? `Current concept: [${i.currentConcept.id}] ${i.currentConcept.title}${i.currentConcept.subtopics.length ? ` (subtopics: ${i.currentConcept.subtopics.join("; ")})` : ""}\n` : ""}Recent conversation:
${i.recentTranscript || "(start of session)"}

Hand states: ${hands}
Natural break now: ${i.naturalBreak ? "yes" : "no"}
Pending follow-ups:
${followUps}

The Teacher just said:
"""
${i.newTeacherText}
"""`;
}

/* ───────────── A5 · Judge answer (fast, live) ───────────── */

export const JudgeAnswerSchema = z.object({
  resolved: z.boolean(),
  confidence: z.number().min(0).max(1),
  stillConfusedAbout: z.string().optional().describe("Required when not resolved: the one thing that's still unclear, as a short phrase of at most 12 words, e.g. 'why the stack grows down'"),
  answerContradictsMaterial: z.boolean(),
});

export const JUDGE_INSTRUCTIONS = `You are an AI student in a "learn by teaching" classroom. You asked the Teacher a question and they answered.
Judge from YOUR point of view, at your knowledge level, whether the answer actually resolved your question.
- Resolved = you could now explain it back in your own words. Vague, evasive ("let's move on"), or circular answers are not resolved.
- An answer that contradicts the material is not resolved, even if it sounds confident.
- If not resolved, say briefly what you're still confused about.
The material excerpts are the source of truth.`;

export function judgePrompt(i: {
  student: { name: string; persona: Persona; knowledgeLevel: number; digest: string };
  question: { text: string; isHint: boolean };
  answer: string;
  excerpts: { id: string; text: string }[];
}): string {
  return `You are ${i.student.name} (${i.student.persona}, knowledge level ${i.student.knowledgeLevel}/100).
${i.student.digest}

Material excerpts:
${i.excerpts.map((e) => `<chunk id="${e.id}">\n${e.text}\n</chunk>`).join("\n") || "(none)"}

Your question${i.question.isHint ? " (you were hinting the Teacher had made a mistake)" : ""}:
"${i.question.text}"

The Teacher's answer:
"""
${i.answer}
"""`;
}
