import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, CircleAlert, Loader2 } from "lucide-react";
import { RefreshWhile } from "@/components/classrooms/refresh-while";
import { EmptyState, PageContainer, Panel } from "@/components/shell/page-container";
import { PageTitle } from "@/components/stationery/page-title";
import { buttonVariants } from "@/components/ui/button";
import { colorHex } from "@/lib/palette";
import { activityRows, type ActivityRow } from "@/lib/server/activity";
import { endAbandonedSessions } from "@/lib/server/session/live";

export const metadata: Metadata = { title: "Activity · Harkness" };

const MODE = { guided: "Guided", open: "Open" } as const;

function formatDate(d: Date) {
  const year = d.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year, hour: "numeric", minute: "2-digit" });
}

/** Every past class, newest first. Each opens its report, where the question-level detail lives. */
export default function ActivityPage() {
  endAbandonedSessions();
  const rows = activityRows();

  return (
    <PageContainer>
      <RefreshWhile active={rows.some((r) => r.status === "scoring")} />
      <header className="mb-8">
        <PageTitle>Activity</PageTitle>
        <p className="mt-3 text-body text-ink-muted">Look back at past classes and their reports.</p>
      </header>

      {rows.length === 0 ? (
        <Panel>
          <EmptyState
            title="No classes yet"
            action={
              <Link href="/" className={buttonVariants({ variant: "primary", size: "lg" })}>
                Find something to teach
              </Link>
            }
          >
            After you teach a session, it shows up here with its score and report.
          </EmptyState>
        </Panel>
      ) : (
        <Panel className="overflow-hidden">
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id}>
                <Link
                  href={r.href}
                  className="flex min-h-16 items-center gap-3 px-4 py-3 -outline-offset-2 transition-colors duration-150 hover:bg-panel-hover sm:gap-4 sm:px-5"
                >
                  <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ background: colorHex(r.classroom.color) }} />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-medium">{r.classroom.name}</span>
                    <span className="block text-small text-ink-muted">
                      <time dateTime={r.startedAt.toISOString()}>{formatDate(r.startedAt)}</time> · {MODE[r.mode]} · {r.timerMinutes} min
                    </span>
                  </span>
                  <Outcome row={r} />
                  <ChevronRight size={18} strokeWidth={1.75} className="shrink-0 text-ink-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </PageContainer>
  );
}

function Outcome({ row }: { row: ActivityRow }) {
  const note = "flex shrink-0 items-center gap-1.5 text-small";
  if (row.status === "live") return <span className={`${note} font-medium text-ink`}>In progress</span>;
  if (row.status === "scoring") {
    return (
      <span className={`${note} text-ink-muted`}>
        <Loader2 size={14} className="animate-spin" aria-hidden /> Scoring…
      </span>
    );
  }
  if (row.overall != null) {
    return (
      <span className="shrink-0 text-h3 tabular-nums">
        <span className="sr-only">Score </span>
        {row.overall}
      </span>
    );
  }
  return (
    <span className={`${note} text-ink`}>
      <CircleAlert size={14} className="text-danger" aria-hidden /> Scoring failed
    </span>
  );
}
