import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Play } from "lucide-react";
import { getDb } from "@/lib/server/db";
import { endAbandonedSessions } from "@/lib/server/session/live";
import { reports, sessions } from "@/db/schema";
import { EmptyState, Panel } from "@/components/shell/page-container";
import { buttonVariants } from "@/components/ui/button";

const STATUS: Record<string, string> = {
  live: "In progress",
  ended: "Scoring…",
  scoring: "Scoring…",
  scored: "",
  scoring_failed: "Scoring failed · retry",
};

function formatDate(d: Date) {
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** Session history (M8, T8.3): newest first, each opens its report. */
export default async function SessionsPage({ params }: PageProps<"/classrooms/[classroomId]/sessions">) {
  const { classroomId } = await params;
  endAbandonedSessions({ classroomId });
  const rows = getDb()
    .select({ s: sessions, overall: reports.overall })
    .from(sessions)
    .leftJoin(reports, eq(reports.sessionId, sessions.id))
    .where(eq(sessions.classroomId, classroomId))
    .orderBy(desc(sessions.startedAt))
    .all();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <p className="text-small text-ink-muted">
          {rows.length ? `${rows.length} session${rows.length === 1 ? "" : "s"}` : "No sessions yet."}
        </p>
        <Link href={`/classrooms/${classroomId}/sessions/new`} className={buttonVariants({ variant: "primary" })}>
          <Play size={14} strokeWidth={1.5} /> Start session
        </Link>
      </div>

      {rows.length === 0 ? (
        <Panel>
          <EmptyState title="Ready when you are">
            Pick Guided or Open, set a timer, and teach. Students raise their hands when something&apos;s unclear, and
            you get a score at the end.
          </EmptyState>
        </Panel>
      ) : (
        <Panel className="divide-y divide-line">
          {rows.map(({ s, overall }) => {
            const href =
              s.status === "live" ? `/live/${s.id}` : `/classrooms/${classroomId}/sessions/${s.id}/report`;
            return (
              <Link key={s.id} href={href} className="flex items-center gap-4 px-4 py-3 transition-colors duration-150 hover:bg-panel-hover">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{formatDate(s.startedAt)}</p>
                  <p className="text-small text-ink-muted">
                    {s.mode === "guided" ? "Guided" : "Open"} · {s.timerMinutes} min
                    {STATUS[s.status] && ` · ${STATUS[s.status]}`}
                  </p>
                </div>
                {overall != null && <span className="font-serif text-h2 italic">{overall}</span>}
              </Link>
            );
          })}
        </Panel>
      )}
    </div>
  );
}
