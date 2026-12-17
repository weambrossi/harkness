import { loadBundle } from "@/lib/server/session/store";
import { transcribe, audioExtension } from "@/lib/server/stt/whisper";
import { MissingEnvError } from "@/lib/server/env";
import { cleanTranscript } from "@/lib/speech/whisperNoise";

/** ~25 s of Opus is well under 1 MB; this leaves room for other codecs. */
const MAX_BYTES = 8 * 1024 * 1024;

/**
 * Transcribes one Teacher utterance (Whisper via OpenRouter). The browser
 * posts the raw recording; the reply is { text }, empty when the clip held
 * no real speech.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[sessionId]/transcribe">) {
  const { sessionId } = await ctx.params;
  const bundle = loadBundle(sessionId);
  if (!bundle || bundle.session.status !== "live") return Response.json({ error: "Session is not live." }, { status: 404 });

  const type = req.headers.get("content-type") ?? "";
  if (!audioExtension(type)) return Response.json({ error: "Unsupported audio type." }, { status: 415 });
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength === 0) return Response.json({ text: "" });
  if (bytes.byteLength > MAX_BYTES) return Response.json({ error: "Recording too long." }, { status: 413 });

  // Names and concept titles help Whisper spell what this class talks about.
  const vocabulary = [...bundle.students.map((s) => s.snapshot.name), ...bundle.concepts.map((c) => c.snapshot.title)].join(", ");
  const language = req.headers.get("x-language")?.slice(0, 2).toLowerCase() || undefined;

  try {
    const text = await transcribe(new Blob([bytes], { type }), { language, prompt: vocabulary, signal: req.signal });
    return Response.json({ text: cleanTranscript(text) });
  } catch (error) {
    if (error instanceof MissingEnvError) return Response.json({ error: error.message }, { status: 503 });
    if ((error as Error).name === "AbortError") return new Response(null, { status: 499 });
    console.error("[transcribe]", error);
    return Response.json({ error: "Couldn't transcribe that. Try again, or type it." }, { status: 502 });
  }
}
