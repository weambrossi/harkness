import { z } from "zod";

export const PERSONAS = ["curious", "skeptic", "confused", "overachiever", "quiet"] as const;
export type Persona = (typeof PERSONAS)[number];

export const PERSONA_LABELS: Record<Persona, string> = {
  curious: "Curious",
  skeptic: "Skeptic",
  confused: "Confused",
  overachiever: "Overachiever",
  quiet: "Quiet",
};

export const PERSONA_DESCRIPTIONS: Record<Persona, string> = {
  curious: "Asks why and what-if; wants to connect ideas.",
  skeptic: "Pushes back and asks for evidence or edge cases.",
  confused: "Loses the thread easily and asks for plain restatements.",
  overachiever: "Already read ahead; asks probing, advanced follow-ups.",
  quiet: "Rarely speaks, but asks pointed questions when something is off.",
};

export const BLOB_VARIANTS = ["round", "tall", "wide", "drop", "square", "bean"] as const;
export type BlobVariant = (typeof BLOB_VARIANTS)[number];

export const AvatarSpecSchema = z.discriminatedUnion("style", [
  z.object({ style: z.literal("blob"), variant: z.enum(BLOB_VARIANTS) }),
  z.object({ style: z.literal("photo"), path: z.string().min(1) }),
]);
export type AvatarSpec = z.infer<typeof AvatarSpecSchema>;

export const AVATAR_STATES = ["idle", "thinking", "raised", "confused", "happy"] as const;
export type AvatarState = (typeof AVATAR_STATES)[number];

/** Shared validation for student settings (presets, saved, seated). */
export const StudentSettingsSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(40),
  avatar: AvatarSpecSchema,
  persona: z.enum(PERSONAS),
  personaNotes: z.string().max(500).default(""),
  knowledgeLevel: z.number().int().min(0).max(100),
  voiceId: z.string().trim().min(1).nullable().default(null),
});
export type StudentSettings = z.infer<typeof StudentSettingsSchema>;

export function levelLabel(level: number): string {
  if (level < 20) return "Beginner";
  if (level < 45) return "Novice";
  if (level < 70) return "Intermediate";
  if (level < 90) return "Advanced";
  return "Expert";
}
