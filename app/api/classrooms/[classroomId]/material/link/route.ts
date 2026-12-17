import { getClassroom } from "@/lib/server/classrooms";
import { createMaterial } from "@/lib/server/material/service";
import { ingestInBackground } from "@/lib/server/material/ingest";
import { fetchLinkMaterial } from "@/lib/server/material/link";
import { LinkError } from "@/lib/material/link";

/** Import material from a link: a web page, a PDF or Office file, or a public Google Doc/Slides. */
export async function POST(req: Request, ctx: RouteContext<"/api/classrooms/[classroomId]/material/link">) {
  const { classroomId } = await ctx.params;
  if (!getClassroom(classroomId)) return Response.json({ error: "Classroom not found" }, { status: 404 });

  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  if (typeof body?.url !== "string") return Response.json({ error: "Paste a link first." }, { status: 400 });

  try {
    const fetched = await fetchLinkMaterial(body.url);
    const material = await createMaterial({ classroomId, ...fetched });
    ingestInBackground(material.id, classroomId);
    return Response.json({ id: material.id, filename: material.filename }, { status: 201 });
  } catch (e) {
    if (e instanceof LinkError) return Response.json({ error: e.message }, { status: 422 });
    console.error("link import failed", e);
    return Response.json({ error: "Something went wrong importing that link. Try again, or upload the file." }, { status: 500 });
  }
}
