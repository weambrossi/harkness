import { listVoices } from "@/lib/server/tts/elevenlabs";
import { MissingEnvError } from "@/lib/server/env";

/** Voice list for the picker: IDs, names, and short descriptions only. */
export async function GET() {
  try {
    const voices = await listVoices();
    return Response.json({ voices: voices.map(({ id, name, description }) => ({ id, name, description })) });
  } catch (error) {
    if (error instanceof MissingEnvError) {
      return Response.json({ voices: [], error: "Add ELEVENLABS_API_KEY to .env.local to choose voices." }, { status: 200 });
    }
    console.error("[voices]", error);
    return Response.json({ voices: [], error: "Couldn't load voices from ElevenLabs." }, { status: 502 });
  }
}
