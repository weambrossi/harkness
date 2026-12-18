import { z } from "zod";
import { draftReview, handleAction, LiveActionError } from "@/lib/server/session/live";
import { loadEvents } from "@/lib/server/session/store";

const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("teach"), text: z.string().min(1).max(8000), input: z.enum(["text", "voice"]) }),
  z.object({ type: z.literal("answer"), questionId: z.string(), text: z.string().min(1).max(8000), input: z.enum(["text", "voice"]) }),
  z.object({ type: z.literal("call_on"), questionId: z.string(), via: z.enum(["click", "voice"]) }),
  z.object({ type: z.literal("expire"), questionId: z.string() }),
  z.object({ type: z.literal("defer"), questionId: z.string() }),
  z.object({ type: z.literal("concept"), index: z.number().int() }),
  z.object({ type: z.literal("tick") }),
  z.object({ type: z.literal("end") }),
]);

const BodySchema = z.object({ action: ActionSchema, afterSeq: z.number().int().min(0).default(0) });

/** Words the Teacher is still saying: gives the class a head start, changes nothing. */
const DraftSchema = z.object({ draft: z.string().trim().min(1).max(8000) });

/**
 * The live loop's single entry point. The client sends only IDs and the
 * Teacher's words; prompts, models, and keys stay on the server.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[sessionId]/act">) {
  const { sessionId } = await ctx.params;
  const body: unknown = await req.json().catch(() => null);
  const draft = DraftSchema.safeParse(body);
  if (draft.success) {
    // Best effort: without it the review just starts when the Teacher pauses.
    await draftReview(sessionId, draft.data.draft).catch((error) => console.error("[draft]", error));
    return new Response(null, { status: 204 });
  }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Invalid action" }, { status: 400 });

  try {
    const events = await handleAction(sessionId, parsed.data.action, parsed.data.afterSeq);
    return Response.json({ events });
  } catch (error) {
    if (error instanceof LiveActionError) {
      const events = error.status === 404 ? [] : loadEvents(sessionId, parsed.data.afterSeq);
      return Response.json({ error: error.message, events }, { status: error.status });
    }
    console.error("[act]", error);
    return Response.json({ error: "Something went wrong.", events: loadEvents(sessionId, parsed.data.afterSeq) }, { status: 500 });
  }
}
