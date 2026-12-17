import { deleteMaterial, getMaterial } from "@/lib/server/material/service";
import { ingestInBackground } from "@/lib/server/material/ingest";
import { readUpload } from "@/lib/server/files";

type Ctx = RouteContext<"/api/classrooms/[classroomId]/material/[materialId]">;

/** Serves the original file (used to show image material in the viewer). */
export async function GET(_req: Request, ctx: Ctx) {
  const { classroomId, materialId } = await ctx.params;
  const material = getMaterial(materialId);
  if (!material || material.classroomId !== classroomId) return new Response("Not found", { status: 404 });
  const bytes = await readUpload(material.storagePath);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": material.mimeType,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(material.filename)}`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}

/** Retry extraction. */
export async function POST(_req: Request, ctx: Ctx) {
  const { classroomId, materialId } = await ctx.params;
  const material = getMaterial(materialId);
  if (!material || material.classroomId !== classroomId) return Response.json({ error: "Not found" }, { status: 404 });
  ingestInBackground(materialId, classroomId);
  return Response.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { classroomId, materialId } = await ctx.params;
  const ok = await deleteMaterial(materialId, classroomId);
  return ok ? Response.json({ ok: true }) : Response.json({ error: "Not found" }, { status: 404 });
}
