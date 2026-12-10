import "server-only";
import type { AiJobName } from "./run";

/**
 * Fixture outputs for AI_MOCK=1, so the UI and tests run offline. A mock may be
 * a function of the prompt text, which lets it use the real item ids.
 */
type MockContext = { prompt: string };
type Mock = unknown | ((ctx: MockContext) => unknown);

const itemIds = (prompt: string) => [...prompt.matchAll(/<item id="([^"]+)"/g)].map((m) => m[1]);
const labels = (prompt: string) => [...prompt.matchAll(/label="([^"]+)"/g)].map((m) => m[1]);

const QUESTIONS = [
  ["value", "What question is this text really trying to answer?"],
  ["main_points", "Walk me through the main argument. Where in the text does it turn?"],
  ["counter", "What's the strongest objection someone on the syllabus would raise against this?"],
  ["personal", "Did this reading change your mind about anything?"],
] as const;

const MOCKS: Partial<Record<AiJobName, Mock>> = {
  ping: { reply: "Hello from the mock model!" },

  examinerTurn: ({ prompt }: MockContext) => {
    const ids = itemIds(prompt);
    const studentTurns = (prompt.match(/^STUDENT/gm) ?? []).length;
    if (prompt.includes("TIME IS UP") && prompt.includes("knowledge most worth having")) {
      return { coaching: "", roadmap: [], note: "", itemId: "general", kind: "closing", say: "That's our time. Thank you, that was a good conversation." };
    }
    if (prompt.includes("TIME IS UP")) {
      return { coaching: "", roadmap: [], note: "Mock note.", itemId: "general", kind: "general", say: "To finish: what is the knowledge most worth having, and why?" };
    }
    const itemIndex = Math.floor(studentTurns / QUESTIONS.length) % Math.max(ids.length, 1);
    const [kind, question] = QUESTIONS[studentTurns % QUESTIONS.length];
    const itemId = ids[itemIndex] ?? "general";
    const opening = studentTurns === 0 ? "Welcome. Let's begin with your first item. " : "";
    return {
      roadmap:
        studentTurns === 0
          ? []
          : [
              { itemId: "general", text: "(Canned) Point to one specific scene as evidence", done: false },
              { itemId: "general", text: "(Canned) Say why the question matters", done: studentTurns > 1 },
            ],
      coaching:
        studentTurns === 0
          ? ""
          : "(Canned) Good: you named what happens. Stronger: point to one specific scene.",
      note: studentTurns === 0 ? "" : "Mock note: the answer was a reasonable start but stayed general.",
      itemId,
      kind,
      say: `${opening}${question}`,
    };
  },

  examReport: ({ prompt }: MockContext) => {
    const ids = itemIds(prompt);
    const passage = labels(prompt)[0] ?? "Sourcebook p. 1";
    return {
      summary: "This is a mock report. You engaged with the questions, but several answers stayed general. Go back to the texts for specifics.",
      items: ids.map((itemId, i) => ({
        itemId,
        rating: i === 0 ? "okay" : "not_reached",
        strengths: i === 0 ? ["You named the central question of the text."] : [],
        gaps: i === 0 ? ["You didn't point to a specific passage when asked where the argument turns."] : [],
        reread: i === 0 ? [{ passage, why: "Look for the moment the argument changes direction." }] : [],
        questionsToThinkAbout: ["What would the author say to your strongest objection?"],
      })),
      questionTypes: [
        { type: "value", rating: "okay", note: "You could say what question the text asks." },
        { type: "counter", rating: "weak", note: "You struggled to state the opposite view in its strongest form." },
      ],
      general: "",
      nextTime: ["For each item, pick one passage you can point to.", "Prepare the best objection to each author."],
    };
  },
};

export function mockFor(job: AiJobName, ctx: MockContext): unknown {
  const mock = MOCKS[job];
  if (mock === undefined) throw new Error(`No AI mock for job "${job}"`);
  return typeof mock === "function" ? (mock as (c: MockContext) => unknown)(ctx) : mock;
}
