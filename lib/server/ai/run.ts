import "server-only";
import { generateText, Output, streamText, type DeepPartial, type LanguageModel, type ModelMessage } from "ai";
import type { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import { aiMockEnabled } from "@/lib/server/env";
import { openRouterModel } from "./client";
import { modelFor, type Tier } from "./models";
import { mockFor } from "./mocks";

export type AiJobName =
  | "ping"
  | "structureMaterial"
  | "summariseFile"
  | "extractConcepts"
  | "mergeConcepts"
  | "writeStudentBrief"
  | "classReview"
  | "judgeAnswer"
  | "scoreSession"
  | "transcribeImage"
  | "evalGrade";

export type RunJobOptions<S extends z.ZodType> = {
  job: AiJobName;
  tier: Tier;
  schema: S;
  instructions: string;
  /** Either a prompt string or full messages (for images). */
  prompt?: string;
  messages?: ModelMessage[];
  timeoutMs?: number;
  temperature?: number;
  /** Cap on the answer. OpenRouter holds credit for the whole allowance up front, so a sane cap matters on a low balance. */
  maxOutputTokens?: number;
  /** "none" skips thinking before answering, for live calls. Default: the model decides. */
  effort?: "none";
  /** Stream the answer: called with everything written so far, unvalidated. */
  onPartial?: (partial: DeepPartial<z.infer<S>>) => void;
  /** Test hook: use this model instead of OpenRouter. */
  model?: LanguageModel;
};

export type RunJobResult<T> = {
  output: T;
  model: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
};

export class AiJobError extends Error {
  constructor(
    public readonly job: AiJobName,
    public readonly kind: "timeout" | "invalid_output" | "credits" | "provider",
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "AiJobError";
  }
}

const LOG_PATH = path.join(process.cwd(), "data", "ai-calls.jsonl");

function logCall(entry: Record<string, unknown>) {
  if (process.env.VITEST) return;
  try {
    fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
    fs.appendFileSync(LOG_PATH, JSON.stringify({ at: new Date().toISOString(), ...entry }) + "\n");
  } catch {
    // Logging must never break a model call.
  }
}

/**
 * The single entry point for every model call in the app: typed structured
 * output, tier-based model choice, timeout, and a JSONL log line with latency
 * and token counts (data/ai-calls.jsonl).
 */
export async function runJob<S extends z.ZodType>(opts: RunJobOptions<S>): Promise<RunJobResult<z.infer<S>>> {
  const modelId = opts.model ? "test-model" : modelFor(opts.tier);
  const started = Date.now();

  if (!opts.model && aiMockEnabled()) {
    const promptText =
      opts.prompt ??
      (opts.messages ?? [])
        .map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content)))
        .join("\n");
    const output = opts.schema.parse(mockFor(opts.job, { prompt: promptText }));
    opts.onPartial?.(output as DeepPartial<z.infer<S>>);
    return { output, model: "mock", latencyMs: 0 };
  }

  // Resolved outside the try so a missing key surfaces as MissingEnvError.
  const model = opts.model ?? openRouterModel(modelId);

  try {
    const request = {
      model,
      instructions: opts.instructions,
      ...(opts.messages ? { messages: opts.messages } : { prompt: opts.prompt ?? "" }),
      output: Output.object({ schema: opts.schema }),
      temperature: opts.temperature,
      maxOutputTokens: opts.maxOutputTokens,
      ...(opts.effort ? { providerOptions: { openrouter: { reasoning: { effort: opts.effort } } } } : {}),
      timeout: opts.timeoutMs,
      maxRetries: 1,
    };
    const result = opts.onPartial ? await streamJob(request, opts.onPartial) : await generateText(request);

    const latencyMs = Date.now() - started;
    const usage = result.usage;
    logCall({
      job: opts.job,
      tier: opts.tier,
      model: modelId,
      latencyMs,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      ok: true,
    });

    return {
      output: result.output as z.infer<S>,
      model: modelId,
      latencyMs,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
    };
  } catch (error) {
    const latencyMs = Date.now() - started;
    const kind = classify(error);
    logCall({ job: opts.job, tier: opts.tier, model: modelId, latencyMs, ok: false, error: kind, detail: String(error).slice(0, 300) });
    throw new AiJobError(opts.job, kind, `AI job "${opts.job}" failed (${kind})`, { cause: error });
  }
}

/** Same result as generateText, reporting the partial output as it arrives. */
async function streamJob<T>(request: Parameters<typeof streamText>[0], onPartial: (partial: T) => void) {
  // Stream errors surface here, not as exceptions.
  let failure: unknown;
  const stream = streamText({ ...request, onError: ({ error }) => void (failure ??= error) });
  try {
    for await (const partial of stream.partialOutputStream) onPartial(partial as T);
    return { output: await stream.output, usage: await stream.usage };
  } catch (error) {
    throw failure ?? error;
  }
}

function classify(error: unknown): AiJobError["kind"] {
  const name = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : String(error);
  if ((error as { statusCode?: number })?.statusCode === 402 || /available credits|insufficient credits|add credits/i.test(message)) return "credits";
  if (name === "AbortError" || name === "TimeoutError" || /timeout|aborted/i.test(message)) return "timeout";
  if (/NoObjectGenerated|NoOutputGenerated|TypeValidation|JSONParse/i.test(name + message)) return "invalid_output";
  return "provider";
}
