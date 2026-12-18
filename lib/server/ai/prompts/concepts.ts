import "server-only";
import { z } from "zod";
import type { agentTopic } from "@/lib/material/notes";
import { shortLocator, type Locator } from "@/lib/material/types";

export type PromptChunk = { id: string; materialName: string; locator: Locator; text: string };

export function formatChunks(chunks: PromptChunk[]): string {
  return chunks
    .map((c) => {
      const where = shortLocator(c.locator);
      return `<chunk id="${c.id}" file="${c.materialName}"${where ? ` at="${where}"` : ""}>\n${c.text}\n</chunk>`;
    })
    .join("\n\n");
}

type AgentTopic = ReturnType<typeof agentTopic>;
type PromptTopic = Pick<AgentTopic, "topic" | "from" | "summary" | "keyPoints"> & Partial<AgentTopic> & { id: string };

/** One file's structured notes. Topic ids are short refs, so citing them costs the model almost nothing. */
export type PromptMaterial = { file: string; subject: string; topics: PromptTopic[] };

function formatMaterials(files: PromptMaterial[]): string {
  return files.map((f) => JSON.stringify(f)).join("\n\n");
}

const ProposedConceptSchema = z.object({
  title: z.string().describe("Short noun phrase, 2–6 words"),
  summary: z.string().describe("One or two sentences: what a learner must be able to explain"),
  topicIds: z.array(z.string()).describe("IDs of the topics that cover this concept, e.g. t3"),
  subtopics: z
    .array(
      z.object({
        title: z.string(),
        summary: z.string(),
        topicIds: z.array(z.string()),
      }),
    )
    .describe("2–6 subtopics that sit inside this concept"),
});

/* A1 · Extract concepts (strong) */
export const ExtractConceptsSchema = z.object({ concepts: z.array(ProposedConceptSchema) });

export const EXTRACT_INSTRUCTIONS = `You build the concept list for a study app where a learner (the Teacher) learns material by teaching it to AI students.

The study material is JSON: one object per file, already split into topics. From it, list the KEY CONCEPTS the Teacher must be able to explain, in a sensible teaching order.
- Usually 5–15 concepts, depending on how much material there is. Fewer for short material.
- Each concept gets 2–6 subtopics: the parts a complete explanation of that concept must cover (e.g. "Supply and demand" → "Price elasticity").
- Titles are short noun phrases. Summaries say what the learner must be able to explain, not trivia.
- Only use what the material covers. Don't add outside topics.
- Cite the ids (t1, t2, …) of the topics that cover each concept and subtopic.
- Skip administrative content (syllabus logistics, due dates, page headers).`;

export function extractPrompt(classroomName: string, files: PromptMaterial[]): string {
  return `Classroom: ${classroomName}\n\nMaterial:\n\n${formatMaterials(files)}`;
}

/* A2 · Merge concepts (strong) */
export const MergeConceptsSchema = z.object({
  newConcepts: z.array(ProposedConceptSchema).describe("Only concepts the existing list does NOT already cover"),
  newSubtopics: z
    .array(
      z.object({
        conceptId: z.string().describe("ID of an existing, non-deleted concept"),
        title: z.string(),
        summary: z.string(),
        topicIds: z.array(z.string()),
      }),
    )
    .describe("New subtopics that belong inside existing concepts"),
  extraSources: z
    .array(
      z.object({
        conceptId: z.string(),
        subtopicTitle: z.string().optional(),
        topicIds: z.array(z.string()),
      }),
    )
    .describe("New topics that support existing concepts"),
});

export const MERGE_INSTRUCTIONS = `You maintain the concept list for a study app where a learner (the Teacher) learns material by teaching it.
New material was added to the classroom. Compare it with the EXISTING concept list.

- Propose only genuinely NEW concepts the existing list doesn't cover (not rewordings or near-duplicates).
- If new material adds a subtopic to an existing concept, put it in newSubtopics with that concept's id.
- If new topics support existing concepts, list them in extraSources.
- Concepts marked deleted="true" were removed by the Teacher on purpose: never propose them again, even reworded.
- Never rename or rewrite existing concepts.
- The new material is JSON, split into topics. Cite the ids (t1, t2, …) of the topics you used.`;

export function mergePrompt(
  classroomName: string,
  existing: { id: string; title: string; deleted: boolean; subtopics: { title: string; deleted: boolean }[] }[],
  files: PromptMaterial[],
): string {
  const list = existing
    .map(
      (c) =>
        `<concept id="${c.id}"${c.deleted ? ' deleted="true"' : ""}>${c.title}${
          c.subtopics.filter((s) => !s.deleted).length
            ? `\n  subtopics: ${c.subtopics
                .filter((s) => !s.deleted)
                .map((s) => s.title)
                .join("; ")}`
            : ""
        }</concept>`,
    )
    .join("\n");
  return `Classroom: ${classroomName}\n\nEXISTING concept list:\n${list}\n\nNEW material:\n\n${formatMaterials(files)}`;
}
