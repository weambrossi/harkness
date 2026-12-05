import "server-only";
import { z } from "zod";
import { runJob } from "@/lib/server/ai/run";
import { chunkUnit, type DraftChunk } from "@/lib/material/chunk";
import { MAX_IMAGE_BYTES } from "@/lib/material/fileKinds";
import { ExtractionError } from "./parsers";

/** A7 · Transcribe image material (vision tier). See docs/TASKS.md. */
export const TranscribeImageSchema = z.object({
  kind: z.enum(["handwritten", "typed", "diagram", "mixed"]),
  text: z.string(),
  diagramDescriptions: z.array(z.string()),
  unreadable: z.boolean(),
});

const INSTRUCTIONS = `You transcribe study material from images for a learning app.
The image may be handwritten notes, a photo of a textbook page, a slide screenshot, or a diagram.
- Transcribe ALL readable text faithfully, in reading order. Keep headings, lists, and equations (use plain text or LaTeX-style notation).
- Do not summarise, correct, or add facts.
- For each diagram or figure, add one plain description of what it shows (labels, arrows, relationships) to diagramDescriptions.
- If almost nothing is legible, set unreadable to true.`;

export async function transcribeImage(input: {
  bytes: Uint8Array;
  mimeType: string;
  filename: string;
}): Promise<DraftChunk[]> {
  if (input.bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new ExtractionError("This image is larger than 10 MB. Resize it and try again.");
  }

  const { output } = await runJob({
    job: "transcribeImage",
    tier: "vision",
    schema: TranscribeImageSchema,
    instructions: INSTRUCTIONS,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: `Transcribe this image of study material (file: ${input.filename}).` },
          { type: "image", image: input.bytes, mediaType: input.mimeType },
        ],
      },
    ],
    timeoutMs: 90_000,
  });

  if (output.unreadable && !output.text.trim()) {
    throw new ExtractionError("Couldn't read this image. Try a sharper, well-lit photo.");
  }

  const body = [
    output.text.trim(),
    output.diagramDescriptions.length
      ? `Diagrams:\n${output.diagramDescriptions.map((d) => `- ${d}`).join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return chunkUnit(body, { page: 1 });
}
