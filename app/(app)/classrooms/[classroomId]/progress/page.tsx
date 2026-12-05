import Link from "next/link";
import { classroomProgress } from "@/lib/server/progress";
import { getClassroom } from "@/lib/server/classrooms";
import { colorHex } from "@/lib/palette";
import { EmptyState, Panel } from "@/components/shell/page-container";
import { buttonVariants } from "@/components/ui/button";
import { ConceptStrengthList } from "@/components/progress/concept-strength-list";
import { MetricTrends } from "@/components/progress/metric-trends";

export default async function ProgressPage({ params }: PageProps<"/classrooms/[classroomId]/progress">) {
  const { classroomId } = await params;
  const classroom = getClassroom(classroomId)!;
  const p = classroomProgress(classroomId);

  if (p.sessionCount === 0) {
    return (
      <Panel>
        <EmptyState
          title="No progress to show yet"
          action={
            <Link href={`/classrooms/${classroomId}/sessions/new`} className={buttonVariants({ variant: "primary" })}>
              Start a session
            </Link>
          }
        >
          Teach a session and get scored. Your concept strengths and score trends build up here over time.
        </EmptyState>
      </Panel>
    );
  }

  return (
    <div className="flex flex-col gap-10">
      <section className="flex items-end gap-3">
        <p className="text-display">
          {p.taught} <span className="text-ink-muted">of</span> {p.total}
        </p>
        <p className="pb-1.5 text-body text-ink-muted">
          concepts taught across {p.sessionCount} scored session{p.sessionCount === 1 ? "" : "s"}
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-label text-ink-muted">Strength per concept</h2>
        <ConceptStrengthList concepts={p.concepts} color={colorHex(classroom.color)} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-label text-ink-muted">Score trends</h2>
        <MetricTrends trends={p.trends} />
      </section>
    </div>
  );
}
