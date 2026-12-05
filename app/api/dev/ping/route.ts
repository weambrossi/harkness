import { z } from "zod";
import { runJob, AiJobError } from "@/lib/server/ai/run";
import { MissingEnvError } from "@/lib/server/env";

/** Dev-only check that OpenRouter is reachable (M0 done-when). */
export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return new Response("Not found", { status: 404 });
  }

  try {
    const result = await runJob({
      job: "ping",
      tier: "fast",
      schema: z.object({ reply: z.string() }),
      instructions: "You are a health check. Answer in JSON.",
      prompt: "Say hello in five words.",
      timeoutMs: 15_000,
    });
    return Response.json({ reply: result.output.reply, model: result.model, latencyMs: result.latencyMs });
  } catch (error) {
    if (error instanceof MissingEnvError) {
      return Response.json({ error: error.message }, { status: 500 });
    }
    const kind = error instanceof AiJobError ? error.kind : "unknown";
    // Only the error kind goes back to the client, never provider details.
    return Response.json({ error: `Model call failed (${kind}). See the server log.` }, { status: 502 });
  }
}
