import { z } from "zod";

/** What one Student knows and is confused about (GLOSSARY "Student brief"; TASKS A3). */
export const StudentBriefSchema = z.object({
  knows: z.array(z.object({ conceptId: z.string(), note: z.string() })),
  confusedAbout: z.array(z.object({ conceptId: z.string(), confusion: z.string() })),
  questionStyle: z.string(),
  vocabularyLevel: z.string(),
  sampleQuestions: z.array(z.string()),
  digest: z.string(),
});
export type StudentBrief = z.infer<typeof StudentBriefSchema>;
