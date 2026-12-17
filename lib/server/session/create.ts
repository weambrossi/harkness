import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { sessionConcepts, sessionStudents, sessions, outlines } from "@/db/schema";
import { getDb, type Db } from "@/lib/server/db";
import { listConcepts } from "@/lib/server/concepts/queries";
import { listStudents } from "@/lib/server/students";
import { digestFor, ensureBriefs } from "@/lib/server/briefs";
import { CLASS_ENERGIES } from "@/lib/session/types";
import { appendEvents } from "./store";

export const CreateSessionSchema = z.object({
  mode: z.enum(["guided", "open"]),
  timerMinutes: z.union([z.literal(5), z.literal(10), z.literal(15)]),
  conceptIds: z.array(z.string()).default([]),
  energy: z.enum(CLASS_ENERGIES).default("engaged"),
  outlineText: z.string().max(20_000).optional(),
});
export type CreateSessionInput = z.input<typeof CreateSessionSchema>;

export class SessionSetupError extends Error {}

/** Creates a session with concept and student snapshots and the session_started event. */
export async function createSession(classroomId: string, input: CreateSessionInput, db: Db = getDb()) {
  const data = CreateSessionSchema.parse(input);
  const seated = listStudents(classroomId, db);
  if (!seated.length) throw new SessionSetupError("Seat at least one student first.");
  const concepts = listConcepts(classroomId, db);
  const chosen =
    data.mode === "guided"
      ? data.conceptIds.map((id) => concepts.find((c) => c.id === id)).filter((c) => c != null)
      : concepts;
  if (data.mode === "guided" && !chosen.length) throw new SessionSetupError("Pick at least one concept to teach.");

  // Make sure every student has a current brief (falls back to a minimal digest on failure).
  await ensureBriefs(classroomId, db);

  const now = Date.now();
  const timerEndsAt = now + data.timerMinutes * 60_000;

  const session = db.transaction((tx) => {
    let outlineId: string | null = null;
    if (data.outlineText?.trim()) {
      outlineId = tx
        .insert(outlines)
        .values({ classroomId, source: "paste", text: data.outlineText.trim() })
        .returning({ id: outlines.id })
        .get().id;
    }
    const s = tx
      .insert(sessions)
      .values({
        classroomId,
        mode: data.mode,
        timerMinutes: data.timerMinutes,
        startedAt: new Date(now),
        timerEndsAt: new Date(timerEndsAt),
        outlineId,
      })
      .returning()
      .get();
    chosen.forEach((c, i) => {
      tx.insert(sessionConcepts)
        .values({
          sessionId: s.id,
          conceptId: c.id,
          position: data.mode === "guided" ? i : null,
          snapshot: { title: c.title, subtopics: c.subtopics.map((st) => ({ id: st.id, title: st.title })) },
        })
        .run();
    });
    for (const st of seated) {
      const { briefId, digest } = digestFor(st, tx as unknown as Db);
      tx.insert(sessionStudents)
        .values({
          sessionId: s.id,
          studentId: st.id,
          briefId,
          snapshot: {
            name: st.name,
            avatar: st.avatar,
            persona: st.persona,
            personaNotes: st.personaNotes,
            knowledgeLevel: st.knowledgeLevel,
            voiceId: st.voiceId,
            seatIndex: st.seatIndex,
            digest,
          },
        })
        .run();
    }
    return s;
  });

  appendEvents(
    session.id,
    [
      {
        type: "session_started",
        at: now,
        payload: {
          mode: data.mode,
          timerMinutes: data.timerMinutes,
          conceptIds: chosen.map((c) => c.id),
          studentIds: seated.map((s) => s.id),
          timerEndsAt,
          energy: data.energy,
        },
      },
    ],
    db,
  );
  return db.select().from(sessions).where(eq(sessions.id, session.id)).get()!;
}
