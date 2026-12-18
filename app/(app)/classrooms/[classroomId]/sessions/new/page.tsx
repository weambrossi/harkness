import Link from "next/link";
import { getClassroom } from "@/lib/server/classrooms";
import { listConcepts } from "@/lib/server/concepts/queries";
import { listStudents } from "@/lib/server/students";
import { EmptyState, Panel } from "@/components/shell/page-container";
import { buttonVariants } from "@/components/ui/button";
import { SessionSetup } from "@/components/session/session-setup";
import { colorHex } from "@/lib/palette";

export default async function NewSessionPage({ params, searchParams }: PageProps<"/classrooms/[classroomId]/sessions/new">) {
  const { classroomId } = await params;
  const { concept } = await searchParams;
  const classroom = getClassroom(classroomId)!;
  const concepts = listConcepts(classroomId);
  const students = listStudents(classroomId);

  if (!students.length) {
    return (
      <Panel>
        <EmptyState
          title="No one to teach yet"
          action={
            <Link href={`/classrooms/${classroomId}/students`} className={buttonVariants({ variant: "primary" })}>
              Seat students
            </Link>
          }
        >
          Seat some students at the table before starting a session.
        </EmptyState>
      </Panel>
    );
  }

  return (
    <SessionSetup
      classroomId={classroomId}
      color={colorHex(classroom.color)}
      concepts={concepts.map((c) => ({ id: c.id, title: c.title, subtopicCount: c.subtopics.length }))}
      studentCount={students.length}
      startAt={concepts.find((c) => c.id === concept)?.id}
    />
  );
}
