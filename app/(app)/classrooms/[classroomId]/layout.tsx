import { notFound } from "next/navigation";
import { getClassroom } from "@/lib/server/classrooms";
import { colorHex, needsLightInk } from "@/lib/palette";
import { ClassroomHeader } from "@/components/classrooms/classroom-header";
import { ClassroomTabs } from "@/components/classrooms/tabs";

export default async function ClassroomLayout({ children, params }: LayoutProps<"/classrooms/[classroomId]">) {
  const { classroomId } = await params;
  const classroom = getClassroom(classroomId);
  if (!classroom) notFound();

  return (
    <div
      style={
        {
          "--accent": colorHex(classroom.color),
          // A dark highlighter under dark ink is unreadable; soften it.
          ...(needsLightInk(classroom.color) ? { "--hl-opacity": 0.35, "--tint": "100%", "--sticky-ink": "#ffffff" } : {}),
        } as React.CSSProperties
      }
    >
      <div className="mx-auto w-full max-w-[960px] px-8 pt-12">
        <ClassroomHeader id={classroom.id} name={classroom.name} />
        <ClassroomTabs classroomId={classroom.id} />
      </div>
      <div className="mx-auto w-full max-w-[960px] px-8 pb-16 pt-8">{children}</div>
    </div>
  );
}
