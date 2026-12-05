import { describe, expect, it } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import { z } from "zod";
import { AiJobError, runJob } from "./run";

const usage = {
  inputTokens: { total: 12, noCache: 12, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 7, text: 7, reasoning: undefined },
};

function modelReturning(text: string) {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text }],
      finishReason: { unified: "stop", raw: undefined },
      usage,
      warnings: [],
    }),
  });
}

const schema = z.object({ reply: z.string() });

describe("runJob", () => {
  it("returns a typed, parsed object with token counts", async () => {
    const result = await runJob({
      job: "ping",
      tier: "fast",
      schema,
      instructions: "Reply.",
      prompt: "hi",
      model: modelReturning(JSON.stringify({ reply: "hello" })),
    });
    expect(result.output).toEqual({ reply: "hello" });
    expect(result.inputTokens).toBe(12);
    expect(result.outputTokens).toBe(7);
  });

  it("throws a typed invalid_output error when the output does not match the schema", async () => {
    const run = runJob({
      job: "ping",
      tier: "fast",
      schema,
      instructions: "Reply.",
      prompt: "hi",
      model: modelReturning(JSON.stringify({ nope: 1 })),
    });
    await expect(run).rejects.toBeInstanceOf(AiJobError);
    await expect(run).rejects.toMatchObject({ kind: "invalid_output" });
  });

  it("times out", async () => {
    const slow = new MockLanguageModelV4({
      doGenerate: async ({ abortSignal }) =>
        new Promise((_, reject) => {
          abortSignal?.addEventListener("abort", () =>
            reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
          );
        }),
    });
    const run = runJob({ job: "ping", tier: "fast", schema, instructions: "x", prompt: "x", model: slow, timeoutMs: 50 });
    await expect(run).rejects.toMatchObject({ kind: "timeout" });
  });

  it("uses fixtures when AI_MOCK=1", async () => {
    const result = await runJob({ job: "ping", tier: "fast", schema, instructions: "x", prompt: "x" });
    expect(result.model).toBe("mock");
    expect(result.output.reply).toMatch(/mock/);
  });
});
