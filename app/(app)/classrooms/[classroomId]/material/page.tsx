import { listMaterials } from "@/lib/server/material/service";
import { MaterialManager } from "@/components/material/material-manager";

export default async function MaterialPage({ params }: PageProps<"/classrooms/[classroomId]/material">) {
  const { classroomId } = await params;
  const materials = listMaterials(classroomId).map((m) => ({
    id: m.id,
    filename: m.filename,
    kind: m.kind,
    status: m.status,
    error: m.error,
    conceptsStatus: m.conceptsStatus,
    conceptsError: m.conceptsError,
    sizeBytes: m.sizeBytes,
    charCount: m.charCount,
  }));
  return <MaterialManager classroomId={classroomId} initial={materials} />;
}
