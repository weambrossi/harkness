import { getClassroom } from "@/lib/server/classrooms";
import { createMaterial, listMaterials } from "@/lib/server/material/service";
import { ingestInBackground } from "@/lib/server/material/ingest";
import { ensureConceptsQueued } from "@/lib/server/concepts/pipeline";
import { kindFor, MAX_UPLOAD_BYTES, SUPPORTED_SUMMARY } from "@/lib/material/fileKinds";

export type MaterialDto = {
  id: string;
  filename: string;
  kind: string;
  status: "uploaded" | "extracting" | "extracted" | "failed";
  error: string | null;
  conceptsStatus: "pending" | "running" | "done" | "failed";
  conceptsError: string | null;
  sizeBytes: number;
  charCount: number;
};

function toDto(m: ReturnType<typeof listMaterials>[number]): MaterialDto {
  return {
    id: m.id,
    filename: m.filename,
    kind: m.kind,
    status: m.status,
    error: m.error,
    conceptsStatus: m.conceptsStatus,
    conceptsError: m.conceptsError,
    sizeBytes: m.sizeBytes,
    charCount: m.charCount,
  };
}

export async function GET(_req: Request, ctx: RouteContext<"/api/classrooms/[classroomId]/material">) {
  const { classroomId } = await ctx.params;
  if (!getClassroom(classroomId)) return Response.json({ error: "Classroom not found" }, { status: 404 });
  ensureConceptsQueued(classroomId);
  return Response.json({ materials: listMaterials(classroomId).map(toDto) });
}

export async function POST(req: Request, ctx: RouteContext<"/api/classrooms/[classroomId]/material">) {
  const { classroomId } = await ctx.params;
  if (!getClassroom(classroomId)) return Response.json({ error: "Classroom not found" }, { status: 404 });

  const form = await req.formData().catch(() => null);
  const files = form?.getAll("file").filter((f): f is File => f instanceof File) ?? [];
  if (!files.length) return Response.json({ error: "No file uploaded." }, { status: 400 });

  const created: MaterialDto[] = [];
  const rejected: { filename: string; error: string }[] = [];

  for (const file of files) {
    const kind = kindFor(file.name);
    if (!kind) {
      rejected.push({ filename: file.name, error: `Harkness can't read this file type. Supported: ${SUPPORTED_SUMMARY}.` });
      continue;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      rejected.push({ filename: file.name, error: "This file is larger than 25 MB." });
      continue;
    }
    if (file.size === 0) {
      rejected.push({ filename: file.name, error: "This file is empty." });
      continue;
    }
    const material = await createMaterial({
      classroomId,
      filename: file.name,
      kind,
      mimeType: file.type,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
    ingestInBackground(material.id, classroomId);
    created.push(toDto(material));
  }

  return Response.json({ created, rejected }, { status: created.length ? 201 : 400 });
}
