import { redirect } from "next/navigation";

export default async function ClassroomIndex({ params }: PageProps<"/classrooms/[classroomId]">) {
  const { classroomId } = await params;
  redirect(`/classrooms/${classroomId}/material`);
}
