import "server-only";
import type { Session } from "@/db/schema";
import { listClassrooms } from "@/lib/server/classrooms";
import { getDb, type Db } from "@/lib/server/db";
import { sessionHistory } from "@/lib/server/session/history";

export type ActivityStatus = "live" | "scoring" | "scored" | "failed";

export type ActivityRow = {
  id: string;
  classroom: { name: string; color: string };
  startedAt: Date;
  mode: Session["mode"];
  timerMinutes: number;
  status: ActivityStatus;
  /** Null until the session has a report. */
  overall: number | null;
  href: string;
};

const STATUS: Record<Session["status"], ActivityStatus> = {
  live: "live",
  ended: "scoring",
  scoring: "scoring",
  scored: "scored",
  scoring_failed: "failed",
};

/** Every session in every classroom, newest first. */
export function activityRows(db: Db = getDb()): ActivityRow[] {
  return listClassrooms(db)
    .flatMap((classroom) =>
      sessionHistory(classroom.id, db).map(({ session: s, report }) => ({
        id: s.id,
        classroom: { name: classroom.name, color: classroom.color },
        startedAt: s.startedAt,
        mode: s.mode,
        timerMinutes: s.timerMinutes,
        status: STATUS[s.status],
        overall: report?.overall ?? null,
        href: s.status === "live" ? `/live/${s.id}` : `/classrooms/${classroom.id}/sessions/${s.id}/report`,
      })),
    )
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
}
