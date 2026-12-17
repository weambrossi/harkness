import { listMaterials } from "@/lib/server/material/service";
import { MaterialManager } from "@/components/material/material-manager";
import { WelcomeBanner } from "@/components/classrooms/welcome-banner";
import { listStudents } from "@/lib/server/students";

export default async function MaterialPage({ params, searchParams }: PageProps<"/classrooms/[classroomId]/material">) {
  const { classroomId } = await params;
  const { welcome } = await searchParams;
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
  return (
    <div className="flex flex-col gap-6">
      {welcome === "1" && (
        <WelcomeBanner classroomId={classroomId} studentCount={listStudents(classroomId).length} materialCount={materials.length} />
      )}
      <MaterialManager classroomId={classroomId} initial={materials} />
    </div>
  );
}
