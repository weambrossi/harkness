import "server-only";
import { queueScoring } from "@/lib/server/scoring/score";
import type { Db } from "@/lib/server/db";

/** When the Teacher ends a session, the report is generated (SPEC §3). */
export function onSessionEnded(sessionId: string, db?: Db): void {
  queueScoring(sessionId, db);
}
