import { z } from "zod";
import type { Locator } from "./types";

/**
 * What Harkness keeps after reading a file: one record per topic.
 * `summary` and `keyPoints` are the Teacher's outline; `facts`, `examples` and
 * `pitfalls` are the detail only the AI agents need (see agentTopic).
 */
export const NotesTopicSchema = z.object({
  title: z.string().describe("Topic title, 2–6 words"),
  sources: z.array(z.string()).describe("IDs of every chunk this topic comes from"),
  summary: z.string().describe("For a busy human: one plain sentence, at most 25 words"),
  keyPoints: z.array(z.string()).describe("For a busy human: 2–4 points, each at most 15 words"),
  facts: z
    .array(z.object({ name: z.string(), detail: z.string() }))
    .describe("For AI agents: every attribute, definition, number, limit, step or rule, e.g. name 'Stack', detail 'Runtime stack for local variables; 8 MB limit on Linux'"),
  examples: z
    .array(
      z.object({
        title: z.string(),
        explanation: z.string().describe("What it shows and the result"),
        code: z.string().describe("The essential code, formula or data as in the source; empty string if none"),
      }),
    )
    .describe("For AI agents: worked examples in the source"),
  pitfalls: z.array(z.string()).describe("For AI agents: mistakes and confusions the source warns about or makes likely"),
});

export const MaterialNotesSchema = z.object({
  subject: z.string().describe("What the whole file is about, 2–8 words"),
  overview: z.string().describe("For a busy human: what this file covers, at most 2 short sentences"),
  topics: z.array(NotesTopicSchema),
});

export type NotesTopic = z.infer<typeof NotesTopicSchema>;
export type MaterialNotes = z.infer<typeof MaterialNotesSchema>;

/** "p. 2–4, 9" from the places a topic was found. */
export function sourceLabel(locators: Locator[]): string {
  const group = (key: "page" | "slide") =>
    [...new Set(locators.map((l) => l[key]).filter((n) => n != null))].sort((a, b) => a - b);
  const slides = group("slide");
  const pages = group("page");
  const numbers = slides.length ? slides : pages;
  if (numbers.length) {
    const ranges: [number, number][] = [];
    for (const n of numbers) {
      const last = ranges.at(-1);
      if (last && n === last[1] + 1) last[1] = n;
      else ranges.push([n, n]);
    }
    const text = ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ");
    return slides.length ? `${numbers.length > 1 ? "slides" : "slide"} ${text}` : `p. ${text}`;
  }
  const starts = locators.map((l) => l.lineStart).filter((n) => n != null);
  if (!starts.length) return "";
  const from = Math.min(...starts);
  const to = Math.max(...locators.map((l) => l.lineEnd ?? l.lineStart ?? from));
  return from === to ? `line ${from}` : `lines ${from}–${to}`;
}

/** One topic as the agents see it: everything, with where it came from. */
export function agentTopic(topic: NotesTopic, locators: Locator[]) {
  return {
    topic: topic.title,
    from: sourceLabel(locators),
    summary: topic.summary,
    keyPoints: topic.keyPoints,
    facts: Object.fromEntries(topic.facts.map((f) => [f.name, f.detail])),
    examples: topic.examples.map((e) => (e.code.trim() ? e : { title: e.title, explanation: e.explanation })),
    pitfalls: topic.pitfalls,
  };
}

/** One line of the live log shown while a file is being read. */
export type ProgressLine = { key: string; text: string; detail?: string; done: boolean };
