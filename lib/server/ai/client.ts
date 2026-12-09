import "server-only";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";
import { openRouterKey } from "@/lib/server/env";

let provider: ReturnType<typeof createOpenRouter> | undefined;

/** An OpenRouter chat model. The key is read server-side only. */
export function openRouterModel(modelId: string): LanguageModel {
  provider ??= createOpenRouter({
    apiKey: openRouterKey(),
    compatibility: "strict",
    headers: { "X-Title": "Harkness FYSM 168" },
  });
  return provider.chat(modelId);
}
