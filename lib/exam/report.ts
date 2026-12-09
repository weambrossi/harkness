import { z } from "zod";

/**
 * The feedback after a practice exam. Deliberately no model answers: Kissel's
 * brief says "If you just memorize what an AI tells you to know, you're doing
 * this course wrong", so the report points back to the texts and to questions
 * worth thinking about instead of telling students what to say.
 */
export const RATINGS = ["strong", "okay", "weak", "not_reached"] as const;
export type Rating = (typeof RATINGS)[number];

export const QUESTION_TYPES = ["value", "stakes", "main_points", "counter", "personal"] as const;

export const ExamReportSchema = z.object({
  summary: z.string().describe("2–4 sentences to the student: how the conversation went overall, plainly and kindly"),
  items: z.array(
    z.object({
      itemId: z.string(),
      rating: z.enum(RATINGS).describe("not_reached = the exam never got to this item"),
      strengths: z.array(z.string()).describe("What they did well on this item, specific (quote or paraphrase them)"),
      gaps: z
        .array(z.string())
        .describe("Where they were vague, inaccurate against the text, or couldn't answer. Describe the gap; do NOT supply the answer"),
      reread: z
        .array(z.object({ passage: z.string().describe("The passage label from the excerpts, e.g. 'Sourcebook p. 3' or 'Wootton p. 315'"), why: z.string() }))
        .describe("Passages worth going back to, with why. Only cite labels that appear in the excerpts"),
      questionsToThinkAbout: z.array(z.string()).describe("1–3 open questions to prepare, in the spirit of the exam's questions"),
    }),
  ),
  questionTypes: z
    .array(z.object({ type: z.enum(QUESTION_TYPES), rating: z.enum(RATINGS), note: z.string() }))
    .describe("How they handled each kind of exam question across items"),
  general: z.string().describe("How they handled the big general question(s), if one was asked; empty if not"),
  nextTime: z.array(z.string()).describe("2–4 concrete things to do before the real exam"),
});

export type ExamReport = z.infer<typeof ExamReportSchema>;

export const QUESTION_TYPE_LABELS: Record<(typeof QUESTION_TYPES)[number] | "general" | "follow_up" | "closing", string> = {
  value: "Why it's valuable",
  stakes: "What's at stake",
  main_points: "Main points",
  counter: "The opposite view",
  personal: "How it changed you",
  general: "General question",
  follow_up: "Follow-up",
  closing: "Closing",
};
