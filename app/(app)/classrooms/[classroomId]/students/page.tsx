import { listPresets, listSavedStudents, listStudents } from "@/lib/server/students";
import { briefStatuses, ensureBriefs } from "@/lib/server/briefs";
import { background, isQueued } from "@/lib/server/queue";
import { StudentsManager } from "@/components/students/students-manager";

export default async function StudentsPage({
  params,
  searchParams,
}: PageProps<"/classrooms/[classroomId]/students">) {
  const { classroomId } = await params;
  const { debug } = await searchParams;

  const students = listStudents(classroomId);
  const statuses = briefStatuses(classroomId);
  const needsWork = statuses.some((s) => s.status === "missing" || s.status === "stale");
  if (needsWork && !isQueued(`briefs:${classroomId}`)) {
    background("briefs", () => ensureBriefs(classroomId));
  }

  return (
    <StudentsManager
      classroomId={classroomId}
      students={students.map((s) => ({
        id: s.id,
        settings: {
          name: s.name,
          avatar: s.avatar,
          persona: s.persona,
          personaNotes: s.personaNotes,
          knowledgeLevel: s.knowledgeLevel,
          voiceId: s.voiceId,
        },
        brief: (() => {
          const st = statuses.find((x) => x.studentId === s.id);
          return {
            status: st?.status ?? "missing",
            content: st?.brief?.brief ?? null,
          };
        })(),
      }))}
      presets={listPresets().map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, persona: p.persona, knowledgeLevel: p.knowledgeLevel, personaNotes: p.personaNotes }))}
      saved={listSavedStudents().map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, persona: p.persona, knowledgeLevel: p.knowledgeLevel, personaNotes: p.personaNotes }))}
      debug={debug === "1"}
    />
  );
}
