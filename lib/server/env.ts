import "server-only";
import { z } from "zod";

/**
 * The ONLY place that reads secrets. Never prefix these with NEXT_PUBLIC_,
 * never return them from a route, never log them.
 */
const EnvSchema = z.object({
  OPENROUTER_API_KEY: z.string().optional(),
  ELEVENLABS_API_KEY: z.string().optional(),
  MODEL_STRONG: z.string().optional(),
  MODEL_FAST: z.string().optional(),
  MODEL_VISION: z.string().optional(),
  AI_MOCK: z.string().optional(),
  /** Shared with the class. Unset = no passcode (local use only). */
  CLASS_PASSCODE: z.string().optional(),
  /** Signs the student cookie. Required when CLASS_PASSCODE is set. */
  SESSION_SECRET: z.string().optional(),
  /** ElevenLabs voice for the examiner. Unset = text only. */
  EXAMINER_VOICE_ID: z.string().optional(),
  COURSE_CORPUS: z.string().optional(),
  DATA_DIR: z.string().optional(),
  MAX_EXAMS_PER_STUDENT_PER_DAY: z.coerce.number().int().positive().optional(),
  MAX_EXAMS_PER_DAY: z.coerce.number().int().positive().optional(),
});

type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

function env(): Env {
  cached ??= EnvSchema.parse(process.env);
  return cached;
}

export class MissingEnvError extends Error {
  constructor(public readonly variable: string) {
    super(`${variable} is not set. Add it to .env.local (see .env.example) and restart the server.`);
    this.name = "MissingEnvError";
  }
}

function required(name: "OPENROUTER_API_KEY" | "ELEVENLABS_API_KEY"): string {
  const value = env()[name]?.trim();
  if (!value) throw new MissingEnvError(name);
  return value;
}

export const openRouterKey = () => required("OPENROUTER_API_KEY");
export const elevenLabsKey = () => required("ELEVENLABS_API_KEY");

export const modelOverrides = () => ({
  strong: env().MODEL_STRONG?.trim() || undefined,
  fast: env().MODEL_FAST?.trim() || undefined,
  vision: env().MODEL_VISION?.trim() || undefined,
});

/** AI_MOCK=1 returns fixtures instead of calling OpenRouter (tests, offline UI work). */
export const aiMockEnabled = () => env().AI_MOCK === "1";

export const classPasscode = () => env().CLASS_PASSCODE?.trim() || null;
export const examinerVoiceId = () => env().EXAMINER_VOICE_ID?.trim() || null;
export const corpusPath = () => env().COURSE_CORPUS?.trim() || "course-data/corpus.json";
export const dataDir = () => env().DATA_DIR?.trim() || "data";

export const limits = () => ({
  examsPerStudentPerDay: env().MAX_EXAMS_PER_STUDENT_PER_DAY ?? 8,
  examsPerDay: env().MAX_EXAMS_PER_DAY ?? 150,
});
