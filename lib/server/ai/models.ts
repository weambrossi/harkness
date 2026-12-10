import "server-only";
import { modelOverrides } from "@/lib/server/env";

/**
 * Model tiers (docs/SPEC.md "Model tiers"). Strong models do one-time work that
 * has to be right; fast models do the live work. Override in .env.local.
 */
export const DEFAULT_MODELS = {
  strong: "deepseek/deepseek-v4.1-flash-1017",
  fast: "anthropic/claude-haiku-5.5",
  // Images and handwriting (M7). Sonnet 5.5 accepts images.
  vision: "anthropic/claude-sonnet-5.5",
} as const;

export type Tier = keyof typeof DEFAULT_MODELS;

export function modelFor(tier: Tier): string {
  return modelOverrides()[tier] ?? DEFAULT_MODELS[tier];
}
