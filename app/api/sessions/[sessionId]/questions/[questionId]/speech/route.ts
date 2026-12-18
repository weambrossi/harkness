import { loadBundle } from "@/lib/server/session/store";
import { listVoices, streamSpeech, VoiceRefusedError } from "@/lib/server/tts/elevenlabs";
import { assignVoices } from "@/lib/students/assignVoices";
import { MissingEnvError } from "@/lib/server/env";
import { replay } from "@/lib/session/machine";

/** Voices this ElevenLabs account may not use, found out the first time one is tried. */
const refused = new Set<string>();

/**
 * Streams a student's question as speech (TASKS T6.4). The browser sends only
 * the question ID; the text and voice ID are looked up here and sent to
 * ElevenLabs with the server-side key. Response: newline-delimited JSON,
 * one object per audio chunk: { audio: base64 mp3, alignment }.
 * Works from the moment the hand goes up, so the voice is ready when called on.
 * Students without a chosen voice get one from the ElevenLabs library.
 * 204 means "no voice available" and the client types the text instead.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/sessions/[sessionId]/questions/[questionId]/speech">) {
  const { sessionId, questionId } = await ctx.params;
  const bundle = loadBundle(sessionId);
  if (!bundle || bundle.session.status !== "live") return new Response(null, { status: 404 });
  const state = replay(bundle.events);
  const q = state.questions[questionId];
  if (!q || (q.status !== "raised" && q.status !== "called_on" && q.status !== "answered")) return new Response(null, { status: 404 });
  const encoder = new TextEncoder();
  let iterator: AsyncGenerator<Awaited<ReturnType<typeof streamSpeech> extends AsyncGenerator<infer T> ? T : never>>;
  try {
    const pickVoice = async () => {
      const chosen = bundle.students.map((s) => ({ id: s.studentId, voiceId: s.snapshot.voiceId && !refused.has(s.snapshot.voiceId) ? s.snapshot.voiceId : null }));
      const needsLibrary = !chosen.find((s) => s.id === q.studentId)?.voiceId;
      const library = needsLibrary ? (await listVoices()).map((v) => v.id) : [];
      return assignVoices(chosen, library, sessionId)[q.studentId];
    };
    let voiceId = await pickVoice();
    if (!voiceId) return new Response(null, { status: 204 });
    iterator = streamSpeech(voiceId, q.text, req.signal);
    // Pull the first chunk before answering, so failures become a clean 204.
    let first: Awaited<ReturnType<typeof iterator.next>>;
    try {
      first = await iterator.next();
    } catch (error) {
      // Some preset voices need a paid ElevenLabs plan. Better another voice than a silent student.
      if (!(error instanceof VoiceRefusedError)) throw error;
      refused.add(voiceId);
      voiceId = await pickVoice();
      if (!voiceId) return new Response(null, { status: 204 });
      iterator = streamSpeech(voiceId, q.text, req.signal);
      first = await iterator.next();
    }
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          if (!first.done) controller.enqueue(encoder.encode(JSON.stringify({ audio: first.value.audioBase64, alignment: first.value.alignment }) + "\n"));
          for await (const chunk of iterator) {
            controller.enqueue(encoder.encode(JSON.stringify({ audio: chunk.audioBase64, alignment: chunk.alignment }) + "\n"));
          }
        } catch (error) {
          if ((error as Error).name !== "AbortError") controller.enqueue(encoder.encode(JSON.stringify({ error: "voice stream failed" }) + "\n"));
        } finally {
          controller.close();
        }
      },
      cancel() {
        iterator.return(undefined);
      },
    });
    return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
  } catch (error) {
    if (!(error instanceof MissingEnvError)) console.error("[speech]", error);
    return new Response(null, { status: 204 });
  }
}
