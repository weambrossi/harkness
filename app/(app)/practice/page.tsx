import Link from "next/link";
import { StartExamForm } from "@/components/exam/start-exam-form";
import { EmptyState, PageContainer, Panel } from "@/components/shell/page-container";
import { PageTitle } from "@/components/stationery/page-title";
import { buttonVariants } from "@/components/ui/button";
import type { Exam } from "@/db/schema";
import { listExams } from "@/lib/server/exams";
import { requireLearner } from "@/lib/server/learner";

const STATUS: Record<Exam["status"], string> = {
  live: "In progress",
  ended: "Writing feedback…",
  reporting: "Writing feedback…",
  reported: "Feedback ready",
  report_failed: "Feedback failed",
};

export default async function PracticePage() {
  const learner = await requireLearner();
  const exams = listExams(learner.id);

  return (
    <PageContainer>
      <PageTitle className="mb-8">Practice exams</PageTitle>

      {learner.items.length === 0 ? (
        <EmptyState
          title="Pick your items first"
          action={
            <Link href="/" className={buttonVariants({ variant: "primary", size: "lg" })}>
              Choose items
            </Link>
          }
        >
          The examiner asks about the items you bring, so choose at least one.
        </EmptyState>
      ) : (
        <Panel className="mb-10 p-6">
          <StartExamForm items={learner.items} />
        </Panel>
      )}

      {exams.length > 0 && (
        <section>
          <h2 className="mb-3 text-h3">Past practice</h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
            {exams.map((e) => (
              <li key={e.id}>
                <Link href={e.status === "live" ? `/exam/${e.id}` : `/exam/${e.id}/report`} className="flex items-center gap-4 px-4 py-3 hover:bg-panel-hover">
                  <span className="text-body">
                    {e.startedAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })},{" "}
                    {e.startedAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-small text-ink-muted">{e.items.map((i) => i.title).join(" · ")}</span>
                  <span className="shrink-0 text-small text-ink-muted">
                    {e.minutes} min · {STATUS[e.status]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PageContainer>
  );
}
