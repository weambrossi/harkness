import { listVoices } from "@/lib/server/tts/elevenlabs";

/** Proxies the voice's preview sample so the browser never talks to ElevenLabs directly. */
export async function GET(_req: Request, ctx: RouteContext<"/api/voices/[voiceId]/preview">) {
  const { voiceId } = await ctx.params;
  try {
    const voice = (await listVoices()).find((v) => v.id === voiceId);
    if (!voice?.previewUrl) return new Response("No preview", { status: 404 });
    const upstream = await fetch(voice.previewUrl);
    if (!upstream.ok || !upstream.body) return new Response("No preview", { status: 502 });
    return new Response(upstream.body, {
      headers: { "Content-Type": upstream.headers.get("content-type") ?? "audio/mpeg", "Cache-Control": "private, max-age=86400" },
    });
  } catch {
    return new Response("No preview", { status: 404 });
  }
}
