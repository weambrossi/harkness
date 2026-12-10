import "server-only";
import { elevenLabsKey } from "@/lib/server/env";

/**
 * ElevenLabs, server-side only. The key is read from lib/server/env.ts and
 * sent only to api.elevenlabs.io. Routes expose voice IDs/names and audio,
 * never the key.
 */
const API = "https://api.elevenlabs.io";
/** Low-latency model for live student questions. */
export const TTS_MODEL = "eleven_flash_v2_5";

export type Voice = { id: string; name: string; description: string; previewUrl: string | null };

type RawVoice = {
  voice_id: string;
  name?: string;
  description?: string | null;
  preview_url?: string | null;
  labels?: Record<string, string> | null;
};

let cache: { at: number; voices: Voice[] } | null = null;
const CACHE_MS = 60 * 60 * 1000;

function describe(v: RawVoice): string {
  const l = v.labels ?? {};
  return [l.gender, l.age, l.accent, l.descriptive ?? l.description, l.use_case].filter(Boolean).join(", ");
}

/** Lists the account's voices (cached for an hour). */
export async function listVoices(): Promise<Voice[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.voices;
  const key = elevenLabsKey();
  const voices: Voice[] = [];
  let token: string | undefined;
  for (let page = 0; page < 5; page++) {
    const url = new URL(`${API}/v2/voices`);
    url.searchParams.set("page_size", "100");
    url.searchParams.set("include_total_count", "false");
    if (token) url.searchParams.set("next_page_token", token);
    const res = await fetch(url, { headers: { "xi-api-key": key } });
    if (!res.ok) throw new Error(`ElevenLabs voices failed (${res.status})`);
    const body = (await res.json()) as { voices: RawVoice[]; has_more?: boolean; next_page_token?: string | null };
    for (const v of body.voices) {
      voices.push({ id: v.voice_id, name: v.name ?? v.voice_id, description: describe(v), previewUrl: v.preview_url ?? null });
    }
    if (!body.has_more || !body.next_page_token) break;
    token = body.next_page_token;
  }
  voices.sort((a, b) => a.name.localeCompare(b.name));
  cache = { at: Date.now(), voices };
  return voices;
}

export type SpeechChunk = {
  audioBase64: string;
  alignment: { characters: string[]; startTimes: number[]; endTimes: number[] } | null;
};

/**
 * Streams speech with character timings, so the dialogue box can type in sync.
 * ElevenLabs returns a stream of JSON objects; we parse them incrementally
 * (newline-delimited or back-to-back) and yield one chunk per object.
 */
export async function* streamSpeech(voiceId: string, text: string, signal?: AbortSignal): AsyncGenerator<SpeechChunk> {
  const url = new URL(`${API}/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream/with-timestamps`);
  url.searchParams.set("output_format", "mp3_44100_128");
  const res = await fetch(url, {
    method: "POST",
    headers: { "xi-api-key": elevenLabsKey(), "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      model_id: TTS_MODEL,
      apply_text_normalization: "on",
      voice_settings: { stability: 0.5, similarity_boost: 0.75 },
    }),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`ElevenLabs TTS failed (${res.status})`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: true });
    let obj: { json: string; rest: string } | null;
    while ((obj = takeJsonObject(buffer))) {
      buffer = obj.rest;
      const parsed = JSON.parse(obj.json) as {
        audio_base64?: string;
        alignment?: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] } | null;
      };
      if (!parsed.audio_base64) continue;
      yield {
        audioBase64: parsed.audio_base64,
        alignment: parsed.alignment
          ? {
              characters: parsed.alignment.characters,
              startTimes: parsed.alignment.character_start_times_seconds,
              endTimes: parsed.alignment.character_end_times_seconds,
            }
          : null,
      };
    }
    if (done) break;
  }
}

/** Pull the first complete top-level JSON object off the front of a buffer. */
export function takeJsonObject(buffer: string): { json: string; rest: string } | null {
  const start = buffer.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < buffer.length; i++) {
    const ch = buffer[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return { json: buffer.slice(start, i + 1), rest: buffer.slice(i + 1) };
    }
  }
  return null;
}

/**
 * A single-use token for ElevenLabs realtime speech-to-text, so the browser
 * can stream the student's mic straight to ElevenLabs without our key.
 * Expires after 15 minutes or on first use.
 */
export async function realtimeSttToken(maxSessionSeconds = 900): Promise<string> {
  const url = new URL(`${API}/v1/single-use-token/realtime_scribe`);
  url.searchParams.set("max_session_duration_seconds", String(maxSessionSeconds));
  const res = await fetch(url, { method: "POST", headers: { "xi-api-key": elevenLabsKey() } });
  if (!res.ok) throw new Error(`ElevenLabs token ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { token?: string };
  if (!body.token) throw new Error("ElevenLabs token: no token in response");
  return body.token;
}
