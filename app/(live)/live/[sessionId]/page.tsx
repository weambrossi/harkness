import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { loadBundle } from "@/lib/server/session/store";
import { endAbandonedSessions } from "@/lib/server/session/live";
import { getClassroom } from "@/lib/server/classrooms";
import { getDb } from "@/lib/server/db";
import { outlines } from "@/db/schema";
import { colorHex } from "@/lib/palette";
import { voicesEnabled } from "@/lib/server/env";
import { LiveClassroom } from "@/components/classroom/live-classroom";

export default async function LivePage({ params, searchParams }: PageProps<"/live/[sessionId]">) {
  const { sessionId } = await params;
  const { debug } = await searchParams;
  endAbandonedSessions({ sessionId });
  const bundle = loadBundle(sessionId);
  if (!bundle) notFound();
  const { session } = bundle;
  if (session.status !== "live") redirect(`/classrooms/${session.classroomId}/sessions/${sessionId}/report`);
  const classroom = getClassroom(session.classroomId)!;
  const outline = session.outlineId
    ? getDb().select().from(outlines).where(eq(outlines.id, session.outlineId)).get()?.text ?? null
    : null;

  return (
    <LiveClassroom
      sessionId={sessionId}
      classroom={{ id: classroom.id, name: classroom.name, color: colorHex(classroom.color) }}
      concepts={bundle.concepts.map((c) => ({ id: c.conceptId, title: c.snapshot.title }))}
      students={bundle.students.map((s) => ({
        id: s.studentId,
        name: s.snapshot.name,
        avatar: s.snapshot.avatar,
        // With ElevenLabs set up, every student speaks (unpicked ones get a library voice).
        hasVoice: voicesEnabled() || Boolean(s.snapshot.voiceId),
      }))}
      initialEvents={bundle.events}
      outline={outline}
      debug={debug === "1"}
    />
  );
}
