import { streamSpeech } from "@/lib/server/tts/elevenlabs";
import { examinerVoiceId, MissingEnvError } from "@/lib/server/env";
import { loadExam } from "@/lib/server/exams";
import { currentLearner } from "@/lib/server/learner";

/**
 * Streams one examiner turn as speech. The browser sends only ids; the text is
 * looked up here and sent to ElevenLabs with the server-side key. Response:
 * newline-delimited JSON, one { audio: base64 mp3, alignment } per chunk.
 * 204 = no voice configured; the client just types the text out.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/exams/[examId]/turns/[turnId]/speech">) {
  const learner = await currentLearner();
  if (!learner) return new Response(null, { status: 401 });
  const { examId, turnId } = await ctx.params;
  const bundle = loadExam(examId, learner.id);
  const turn = bundle?.turns.find((t) => t.id === turnId && t.role === "examiner");
  if (!bundle || bundle.exam.status !== "live" || !turn) return new Response(null, { status: 404 });
  const voiceId = examinerVoiceId();
  if (!voiceId) return new Response(null, { status: 204 });

  const encoder = new TextEncoder();
  try {
    const iterator = streamSpeech(voiceId, turn.text, req.signal);
    // Pull the first chunk before answering, so failures become a clean 204.
    const first = await iterator.next();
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
