import "server-only";
import type { AiJobName } from "./run";

/**
 * Fixture outputs for AI_MOCK=1, so the UI and tests run offline. A mock may be
 * a function of the prompt text, which lets it cite real chunk/student/question
 * IDs from the request.
 */
type MockContext = { prompt: string };
type Mock = unknown | ((ctx: MockContext) => unknown);

/** Chunk ids cited inside the structured notes JSON. */
const noteChunkIds = (prompt: string) => [...prompt.matchAll(/"chunkIds":\[([^\]]*)\]/g)].flatMap((m) => JSON.parse(`[${m[1]}]`) as string[]);
const ids = (prompt: string, tag: string) => [...prompt.matchAll(new RegExp(`<${tag} id="([^"]+)"`, "g"))].map((m) => m[1]);
const pick = <T,>(arr: T[], i: number) => (arr.length ? arr[i % arr.length] : undefined);

const MOCK_CONCEPTS = [
  ["Core definitions", ["Key terms", "Why it matters"]],
  ["How the parts fit together", ["Components", "Relationships"]],
  ["Worked examples", ["Simple case", "Edge cases"]],
  ["Common mistakes", ["Misconceptions", "How to check your work"]],
  ["Applying it", ["When to use it", "Trade-offs"]],
] as const;

const MOCKS: Partial<Record<AiJobName, Mock>> = {
  ping: { reply: "Hello from the mock model!" },

  structureMaterial: ({ prompt }: MockContext) => ({
    subject: "Mock subject",
    overview: "Mock overview of the file.",
    topics: ids(prompt, "chunk").map((id, i) => ({
      title: `Topic ${i + 1}`,
      sources: [id],
      summary: "Mock summary of this topic.",
      keyPoints: ["First point", "Second point"],
      facts: [{ name: "Example fact", detail: "A detail only agents see." }],
      examples: [],
      pitfalls: [],
    })),
  }),

  extractConcepts: ({ prompt }: MockContext) => {
    const chunkIds = noteChunkIds(prompt);
    return {
      concepts: MOCK_CONCEPTS.map(([title, subs], i) => ({
        title,
        summary: `Mock concept ${i + 1} drawn from the material.`,
        sourceChunkIds: [pick(chunkIds, i)].filter(Boolean),
        subtopics: subs.map((s, j) => ({ title: s, summary: "", sourceChunkIds: [pick(chunkIds, i + j)].filter(Boolean) })),
      })),
    };
  },

  mergeConcepts: ({ prompt }: MockContext) => {
    const chunkIds = noteChunkIds(prompt);
    return {
      newConcepts: [
        {
          title: "Related ideas from new material",
          summary: "Mock concept added by a merge.",
          sourceChunkIds: chunkIds.slice(0, 1),
          subtopics: [{ title: "Connections", summary: "", sourceChunkIds: chunkIds.slice(0, 1) }],
        },
      ],
      newSubtopics: [],
      extraSources: [],
    };
  },

  writeStudentBrief: ({ prompt }: MockContext) => {
    const conceptIds = ids(prompt, "concept");
    const name = prompt.match(/- Name: (.+)/)?.[1] ?? "Student";
    const level = Number(prompt.match(/Knowledge level: (\d+)/)?.[1] ?? 50);
    const confusions = level < 30 ? 3 : level < 70 ? 2 : 1;
    return {
      knows: conceptIds.slice(0, Math.max(1, Math.round((conceptIds.length * level) / 100))).map((id) => ({ conceptId: id, note: "Has the basic idea." })),
      confusedAbout: conceptIds.slice(-confusions).map((id) => ({ conceptId: id, confusion: "Mixes up how this differs from the previous idea." })),
      questionStyle: "Short, direct questions.",
      vocabularyLevel: level < 40 ? "Everyday words; unfamiliar with jargon." : "Comfortable with the core terms.",
      sampleQuestions: ["Can you give an example?", "Why does that work?", "How is that different from what you said before?"],
      digest: `You are ${name} (mock brief). Knowledge level ${level}/100. Ask short, direct questions and ask for examples when something is abstract.`,
    };
  },

  /**
   * Mock class review: the first idle student asks when the Teacher says
   * something substantial; "wrong" when the text contains a planted marker
   * ("always", "never", "can't", "duplicates"); follow-ups re-ask at a break.
   */
  classReview: ({ prompt }: MockContext) => {
    const idle = [...prompt.matchAll(/<student id="([^"]+)" name="([^"]+)"/g)].map((m) => ({ id: m[1], name: m[2] }));
    const hands = prompt.match(/Hand states: (.+)/)?.[1] ?? "";
    const free = idle.filter((s) => new RegExp(`${s.name}: idle`).test(hands));
    const said = prompt.split('The Teacher just said:\n"""\n')[1]?.split('\n"""')[0] ?? "";
    const followUp = prompt.match(/- student (\S+), original question \[([^\]]+)\]/);
    const breakNow = /Natural break now: yes/.test(prompt);
    const candidates = [];
    if (followUp && breakNow) {
      candidates.push({ studentId: followUp[1], urge: 0.9, trigger: "follow_up", question: "Sorry, I'm still lost. Could you say it another way, maybe with an example?", isHint: false, followUpOf: followUp[2] });
    }
    const wrong = /\b(always|never|can't|duplicates)\b/i.test(said);
    const target = free.find((s) => s.id !== followUp?.[1]);
    if (target && (wrong || said.length > 60)) {
      candidates.push(
        wrong
          ? { studentId: target.id, urge: 0.95, trigger: "wrong", question: "Hmm, are you sure about that? I thought the material said something a bit different.", isHint: true }
          : { studentId: target.id, urge: 0.7, trigger: "unclear", question: "Could you give an example of that?", isHint: false },
      );
    }
    return {
      issues: wrong ? [{ kind: "wrong", teacherStatement: said.slice(0, 120) }] : [],
      topicEnded: false,
      candidates,
    };
  },

  judgeAnswer: ({ prompt }: MockContext) => {
    const answer = prompt.split('The Teacher\'s answer:\n"""\n')[1]?.split('\n"""')[0] ?? "";
    const vague = answer.length < 30 || /not sure|move on|don't know/i.test(answer);
    return vague
      ? { resolved: false, confidence: 0.8, stillConfusedAbout: "how it actually works", answerContradictsMaterial: false }
      : { resolved: true, confidence: 0.85, answerContradictsMaterial: false };
  },

  /** Mock grader: cites the real concept/subtopic/question/event IDs in the prompt. */
  scoreSession: ({ prompt }: MockContext) => {
    const concepts = [...prompt.matchAll(/<concept id="([^"]+)" title="([^"]+)">([\s\S]*?)<\/concept>/g)].map((m) => ({
      id: m[1],
      title: m[2],
      subs: [...m[3].matchAll(/<subtopic id="([^"]+)">([^<]*)</g)].map((s) => ({ id: s[1], title: s[2] })),
    }));
    const transcript = prompt.split("Transcript:\n")[1]?.split("\n\nQuestions:")[0] ?? "";
    const teacherLines = [...transcript.matchAll(/\[([^\]]+)\] \S+ Teacher: (.+)/g)].map((m) => ({ id: m[1], text: m[2] }));
    const chunkIds = ids(prompt, "chunk");
    const questions = [...prompt.matchAll(/<question id="([^"]+)"[^>]*>\nQ: [^\n]*\nA: ([^\n]*)/g)].map((m) => ({ id: m[1], answer: m[2] }));
    const taught = teacherLines.map((t) => t.text.toLowerCase()).join(" ");
    const touched = concepts.filter((c) => taught.includes(c.title.toLowerCase().split(" ")[0]) || concepts.indexOf(c) === 0);
    const wrong = teacherLines.find((t) => /\b(always|never|can't|duplicates)\b/i.test(t.text));
    return {
      accuracy: {
        score: wrong ? 60 : 90,
        mistakes: wrong ? [{ eventId: wrong.id, statement: wrong.text, whyWrong: "The material says otherwise (mock).", chunkIds: chunkIds.slice(0, 1) }] : [],
      },
      coverage: {
        touchedConceptIds: touched.map((c) => c.id),
        subtopics: touched.flatMap((c) => (c.subs.length ? c.subs : [{ id: c.id, title: "" }]).map((s, i) => ({ conceptId: c.id, subtopicId: s.id, explained: i === 0 ? 1 : 0 }))),
        gaps: touched.flatMap((c) => c.subs.slice(1).map((s) => ({ conceptId: c.id, subtopicId: s.id, text: `You never explained ${s.title}.`, chunkIds: chunkIds.slice(0, 1) }))),
      },
      clarity: { score: 75, notes: "Mostly clear; a few terms went undefined (mock)." },
      questions: questions.map((q) => ({
        questionId: q.id,
        score: /not answered|not sure|move on/i.test(q.answer) || q.answer.length < 30 ? 25 : 80,
        couldBeClearer: "Use a concrete example (mock).",
      })),
      conceptStrength: touched.map((c, i) => ({
        conceptId: c.id,
        rating: wrong && i === 0 ? "weak" : i % 2 ? "okay" : "strong",
        explainedScore: wrong && i === 0 ? 40 : 75,
        rationale: "Mock rating.",
      })),
    };
  },

  evalGrade: { leaksAnswer: false, isHint: true, reason: "mock grade" },

  transcribeImage: {
    kind: "handwritten",
    text: "Mock transcription of handwritten notes.\n\nKey idea: teaching something is the best way to learn it.",
    diagramDescriptions: ["A mock arrow diagram linking two ideas."],
    unreadable: false,
  },
};

export function registerMock(job: AiJobName, mock: Mock) {
  MOCKS[job] = mock;
}

export function mockFor(job: AiJobName, ctx: MockContext): unknown {
  if (!(job in MOCKS)) throw new Error(`No AI_MOCK fixture for job "${job}"`);
  const mock = MOCKS[job];
  return structuredClone(typeof mock === "function" ? (mock as (c: MockContext) => unknown)(ctx) : mock);
}
