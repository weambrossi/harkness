import type { StudentSettings } from "@/lib/students/types";

/**
 * Preset students that ship with the app (SPEC §2). The roster is an interim
 * choice (open question #15); edit here and the seed upserts by id.
 *
 * Voice IDs are ElevenLabs premade voices; if one isn't available on your
 * account, that student falls back to text only (pick another in the editor).
 */
export const PRESETS: (StudentSettings & { id: string })[] = [
  {
    id: "preset_ana",
    name: "Ana",
    avatar: { style: "blob", variant: "round" },
    persona: "curious",
    personaNotes: "Loves real-world examples and asks how ideas connect.",
    knowledgeLevel: 40,
    voiceId: "21m00Tcm4TlvDq8ikWAM",
  },
  {
    id: "preset_ben",
    name: "Ben",
    avatar: { style: "blob", variant: "tall" },
    persona: "skeptic",
    personaNotes: "Wants proof and counterexamples before he believes anything.",
    knowledgeLevel: 60,
    voiceId: "ErXwobaYiN019PkySvjV",
  },
  {
    id: "preset_cleo",
    name: "Cleo",
    avatar: { style: "blob", variant: "drop" },
    persona: "confused",
    personaNotes: "New to the subject; gets lost when jargon isn't explained.",
    knowledgeLevel: 15,
    voiceId: "MF3mGyEYCl7XYWbV9V6O",
  },
  {
    id: "preset_dev",
    name: "Dev",
    avatar: { style: "blob", variant: "square" },
    persona: "overachiever",
    personaNotes: "Read ahead; pushes on edge cases and deeper 'why' questions.",
    knowledgeLevel: 85,
    voiceId: "TxGEqnHWrfWFTfGW9XjX",
  },
  {
    id: "preset_eli",
    name: "Eli",
    avatar: { style: "blob", variant: "wide" },
    persona: "quiet",
    personaNotes: "Speaks rarely, but notices when something doesn't add up.",
    knowledgeLevel: 50,
    voiceId: "pNInz6obpgDQGcFmaJgB",
  },
  {
    id: "preset_fay",
    name: "Fay",
    avatar: { style: "blob", variant: "bean" },
    persona: "curious",
    personaNotes: "Asks 'what if' questions and wants to try ideas on new cases.",
    knowledgeLevel: 25,
    voiceId: "AZnzlk1XvdvUeBnXmlld",
  },
];

/** The one-click default class (open question #16): four students. */
export const DEFAULT_CLASS = ["preset_ana", "preset_ben", "preset_cleo", "preset_dev"];
