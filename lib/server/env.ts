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
  MODEL_TRANSCRIBE: z.string().optional(),
  AI_MOCK: z.string().optional(),
});

type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

function env(): Env {
  cached ??= EnvSchema.parse(process.env);
  return cached;
}

export class MissingEnvError extends Error {
  constructor(public readonly variable: string) {
    super(`${variable} is not set. Add it to .env.local (see .env.example) and restart the dev server.`);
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

/** Whisper on OpenRouter transcribes the Teacher's voice. */
export const transcribeModel = () => env().MODEL_TRANSCRIBE?.trim() || "openai/whisper-large-v3-turbo";

/** True when students can speak (an ElevenLabs key is configured). */
export const voicesEnabled = () => Boolean(env().ELEVENLABS_API_KEY?.trim());

/** AI_MOCK=1 returns fixtures instead of calling OpenRouter (tests, offline UI work). */
export const aiMockEnabled = () => env().AI_MOCK === "1";
