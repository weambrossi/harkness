import "server-only";
import { formatChunks, type PromptChunk } from "./concepts";

/* A0 · Structure one file (strong) */
export const NOTES_INSTRUCTIONS = `You turn one study file into structured notes. Two readers use them:
- A human who wants the gist in under a minute: subject, overview, and each topic's summary and keyPoints. Plain words, no filler, no repeating the title.
- AI agents that will quiz and grade the human WITHOUT seeing the file: each topic's facts, examples and pitfalls. Be complete and exact here.

Rules:
- Group by topic, not by page. Merge consecutive slides about the same thing into one topic, in the file's order. Usually 3–12 topics.
- facts are named attributes: one name, one self-contained detail. Keep every number, limit, name, command and definition that matters.
- The text was extracted from a file, so diagrams arrive as scattered labels. Use what they clearly say; never guess what a diagram showed.
- Only use what the file says. Never add outside knowledge.
- Leave out slide numbers, course headers, dates and logistics.
- sources: the ids of the <chunk id="..."> tags the topic comes from.`;

export const OVERVIEW_INSTRUCTIONS = `You get the topic list of one long study file, in order. Write its subject, and an overview a busy human reads first: what the file covers from start to finish, at most 2 short sentences, plain words. Only use the topics given.`;

export function notesPrompt(filename: string, part: { index: number; total: number }, chunks: PromptChunk[]): string {
  return `File: ${filename}${part.total > 1 ? ` (part ${part.index + 1} of ${part.total})` : ""}\n\n${formatChunks(chunks)}`;
}
