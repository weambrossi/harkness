import "server-only";
import { openRouterKey, transcribeModel } from "@/lib/server/env";

const URL_ = "https://openrouter.ai/api/v1/audio/transcriptions";

/** Browser recording types we accept, and the file extension Whisper reads them by. */
const EXTENSIONS: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
};

export function audioExtension(mimeType: string): string | null {
  return EXTENSIONS[mimeType.split(";")[0].trim().toLowerCase()] ?? null;
}

/**
 * Transcribes one Teacher utterance with Whisper through OpenRouter. The key
 * stays on the server; the browser only ever sends audio to our own route.
 */
export async function transcribe(audio: Blob, opts: { language?: string; prompt?: string; signal?: AbortSignal } = {}): Promise<string> {
  const ext = audioExtension(audio.type);
  if (!ext) throw new Error(`Unsupported audio type: ${audio.type}`);
  const form = new FormData();
  form.set("file", audio, `utterance.${ext}`);
  form.set("model", transcribeModel());
  if (opts.language) form.set("language", opts.language);
  // A short prompt of course vocabulary helps Whisper spell names and terms.
  if (opts.prompt) form.set("prompt", opts.prompt.slice(0, 800));
  const res = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: `Bearer ${openRouterKey()}`, "X-Title": "Harkness (local)" },
    body: form,
    signal: opts.signal,
  });
  if (!res.ok) throw new Error(`Transcription failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { text?: string };
  return body.text ?? "";
}
