import { cookies } from "next/headers";
import { setupHiddenCookie } from "@/lib/classrooms/setup";
import { toMaterialDto } from "@/lib/server/material/dto";
import { ensureNotes } from "@/lib/server/material/notes";
import { listMaterials } from "@/lib/server/material/service";
import { MaterialManager } from "@/components/material/material-manager";

export default async function MaterialPage({ params }: PageProps<"/classrooms/[classroomId]/material">) {
  const { classroomId } = await params;
  ensureNotes(classroomId);
  const materials = listMaterials(classroomId).map(toMaterialDto);
  // With no material the setup cards show unless the teacher hid them.
  const setupVisible = !(await cookies()).has(setupHiddenCookie(classroomId));
  return <MaterialManager classroomId={classroomId} initial={materials} setupVisible={setupVisible} />;
}
