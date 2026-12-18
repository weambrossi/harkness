import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getClassroom } from "@/lib/server/classrooms";
import { colorHex, needsLightInk } from "@/lib/palette";
import { ClassroomHeader } from "@/components/classrooms/classroom-header";
import { SetupChecklist } from "@/components/classrooms/setup-checklist";
import { setupHiddenCookie, setupSteps } from "@/lib/classrooms/setup";
import { listMaterials } from "@/lib/server/material/service";
import { listPresets, listSavedStudents, listStudents, toPickView } from "@/lib/server/students";

export default async function ClassroomLayout({ children, params }: LayoutProps<"/classrooms/[classroomId]">) {
  const { classroomId } = await params;
  const classroom = getClassroom(classroomId);
  if (!classroom) notFound();

  const hidden = (await cookies()).has(setupHiddenCookie(classroom.id));
  const steps = hidden
    ? null
    : setupSteps({ materials: listMaterials(classroom.id).length, students: listStudents(classroom.id).length });
  const showSetup = steps !== null && steps.some((s) => !s.done);

  return (
    <div
      data-sheet
      className="classroom-page sheet"
      style={
        {
          "--accent": colorHex(classroom.color),
          // A dark highlighter under dark ink is unreadable; soften it.
          ...(needsLightInk(classroom.color) ? { "--hl-opacity": 0.35, "--tint": "100%", "--sticky-ink": "#ffffff" } : {}),
        } as React.CSSProperties
      }
    >
      <div className="mx-auto w-full max-w-[960px] px-5 pt-7 sm:px-10 sm:pt-9">
        <ClassroomHeader id={classroom.id} name={classroom.name} />
        {showSetup && steps && (
          <SetupChecklist
            classroomId={classroom.id}
            steps={steps}
            presets={listPresets().map(toPickView)}
            saved={listSavedStudents().map(toPickView)}
          />
        )}
      </div>
      <div className="mx-auto w-full max-w-[960px] px-5 pb-16 pt-6 sm:px-10">{children}</div>
    </div>
  );
}
