import { getSession, loadEvents } from "@/lib/server/session/store";

/** Events after ?after=<seq>, for catching up (e.g. after a reload or a dropped response). */
export async function GET(req: Request, ctx: RouteContext<"/api/sessions/[sessionId]/events">) {
  const { sessionId } = await ctx.params;
  if (!getSession(sessionId)) return Response.json({ error: "Not found" }, { status: 404 });
  const after = Number(new URL(req.url).searchParams.get("after") ?? 0) || 0;
  return Response.json({ events: loadEvents(sessionId, after) });
}
