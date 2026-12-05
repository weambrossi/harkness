import "server-only";
import { PERSONA_DESCRIPTIONS, levelLabel, type Persona } from "@/lib/students/types";
import { formatChunks, type PromptChunk } from "./concepts";

export const BRIEF_INSTRUCTIONS = `You write a private "student brief" for an AI student in a study app.
A human (the Teacher) learns material by teaching it to a table of AI students. Each AI student is played live by a small, fast model that only sees this brief, so make it concrete.

Write what THIS student already knows and what they are confused about, scaled to their knowledge level (0 = complete beginner, 100 = expert) and shaped by their persona.
- knows: concepts they already partly understand (by concept id), with a short note. Beginners know little; advanced students know most basics.
- confusedAbout: realistic misconceptions or gaps a student at this level would have, tied to concept ids. Beginners have more and more basic confusions; advanced students have subtle ones.
- questionStyle: how this persona asks questions (tone, length, what they push on).
- vocabularyLevel: which words they'd naturally use or not know.
- sampleQuestions: 3–5 questions they might ask during a lesson, in their voice.
- digest: at most 120 words summarising all of the above, written in second person ("You are ..."), for the live model.
Stay inside the classroom's material; never invent facts about the subject.`;

export function briefPrompt(input: {
  classroomName: string;
  student: { name: string; persona: Persona; personaNotes: string; knowledgeLevel: number };
  concepts: { id: string; title: string; summary: string; subtopics: string[] }[];
  excerpts: PromptChunk[];
}): string {
  const s = input.student;
  const concepts = input.concepts
    .map((c) => `<concept id="${c.id}">${c.title}: ${c.summary}${c.subtopics.length ? ` (subtopics: ${c.subtopics.join("; ")})` : ""}</concept>`)
    .join("\n");
  return `Classroom: ${input.classroomName}

Student:
- Name: ${s.name}
- Persona: ${s.persona} (${PERSONA_DESCRIPTIONS[s.persona]})${s.personaNotes ? `\n- Personality notes: ${s.personaNotes}` : ""}
- Knowledge level: ${s.knowledgeLevel}/100 (${levelLabel(s.knowledgeLevel)})

Concept list:
${concepts || "(no concepts yet)"}

Material excerpts:
${formatChunks(input.excerpts) || "(none)"}`;
}
