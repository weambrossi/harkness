import { notFound, redirect } from "next/navigation";
import { ReportView } from "@/components/report/report-view";
import { ReportPending } from "@/components/report/report-pending";
import { PageContainer } from "@/components/shell/page-container";
import { PageTitle } from "@/components/stationery/page-title";
import { hasStudentTurns, loadExam } from "@/lib/server/exams";
import { requireLearner } from "@/lib/server/learner";

export default async function ReportPage({ params }: PageProps<"/exam/[examId]/report">) {
  const { examId } = await params;
  const learner = await requireLearner();
  const bundle = loadExam(examId, learner.id);
  if (!bundle) notFound();
  const { exam, turns } = bundle;
  if (exam.status === "live") redirect(`/exam/${examId}`);

  return (
    <PageContainer>
      <PageTitle className="mb-2">Feedback</PageTitle>
      <p className="mb-8 text-small text-ink-muted">
        Practice exam, {exam.startedAt.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })} · {exam.minutes} min ·{" "}
        {exam.items.length} item{exam.items.length === 1 ? "" : "s"}
      </p>
      {!hasStudentTurns(turns) ? (
        <p className="text-body text-ink-muted">You ended before answering anything, so there&apos;s nothing to give feedback on.</p>
      ) : exam.status === "reported" && exam.report ? (
        <ReportView exam={exam} turns={turns} report={exam.report} />
      ) : (
        <ReportPending examId={exam.id} failed={exam.status === "report_failed"} error={exam.reportError} />
      )}
    </PageContainer>
  );
}
