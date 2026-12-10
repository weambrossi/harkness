import { MissingEnvError } from "@/lib/server/env";
import { currentLearner } from "@/lib/server/learner";
import { realtimeSttToken } from "@/lib/server/tts/elevenlabs";

/**
 * A single-use ElevenLabs realtime speech-to-text token for the signed-in
 * student's mic. 503 = no ElevenLabs key configured.
 */
export async function POST() {
  const learner = await currentLearner();
  if (!learner) return Response.json({ error: "Join the class first." }, { status: 401 });
  try {
    return Response.json({ token: await realtimeSttToken() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof MissingEnvError) return Response.json({ error: "Voice input isn't set up." }, { status: 503 });
    console.error("[stt token]", error);
    return Response.json({ error: "Couldn't start the microphone. Try again." }, { status: 502 });
  }
}
