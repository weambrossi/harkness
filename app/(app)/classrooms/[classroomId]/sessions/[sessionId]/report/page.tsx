import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { getDb } from "@/lib/server/db";
import { reports } from "@/db/schema";
import { loadBundle, listSessionQuestions } from "@/lib/server/session/store";
import { queueScoring } from "@/lib/server/scoring/score";
import { isQueued } from "@/lib/server/queue";
import { chunkRefs, sourceHref } from "@/lib/server/material/chunkInfo";
import { shortLocator } from "@/lib/material/types";
import { ReportView, type ReportData } from "@/components/report/report-view";
import { ScoringStatus } from "@/components/report/scoring-status";

export default async function ReportPage({ params }: PageProps<"/classrooms/[classroomId]/sessions/[sessionId]/report">) {
  const { classroomId, sessionId } = await params;
  const bundle = loadBundle(sessionId);
  if (!bundle || bundle.session.classroomId !== classroomId) notFound();
  const { session } = bundle;

  const back = (
    <Link href={`/classrooms/${classroomId}/sessions`} className="mb-6 flex w-fit items-center gap-1 text-small text-ink-muted hover:text-ink">
      <ArrowLeft size={14} strokeWidth={1.5} /> Sessions
    </Link>
  );

  if (session.status === "live") {
    return (
      <div>
        {back}
        <ScoringStatus status="live" sessionId={sessionId} />
      </div>
    );
  }

  const report = getDb().select().from(reports).where(eq(reports.sessionId, sessionId)).get();
  if (!report) {
    // Recover after a restart: an ended session with no report and no job running.
    if ((session.status === "ended" || session.status === "scoring") && !isQueued(`score:${sessionId}`)) queueScoring(sessionId);
    return (
      <div>
        {back}
        <ScoringStatus
          status={session.status === "scoring_failed" ? "failed" : "scoring"}
          error={session.scoringError}
          sessionId={sessionId}
          students={bundle.students.map((s) => ({ id: s.studentId, name: s.snapshot.name, avatar: s.snapshot.avatar }))}
          askers={[...new Set(listSessionQuestions(sessionId).filter((q) => q.calledOnAt != null).map((q) => q.studentId))]}
        />
      </div>
    );
  }

  const students = new Map(bundle.students.map((s) => [s.studentId, s.snapshot]));
  const conceptTitles = new Map(bundle.concepts.map((c) => [c.conceptId, c.snapshot.title]));
  const subtopicTitles = new Map(bundle.concepts.flatMap((c) => c.snapshot.subtopics.map((s) => [s.id, s.title] as const)));
  const refs = chunkRefs([...report.gaps.flatMap((g) => g.chunkIds), ...report.mistakes.flatMap((m) => m.chunkIds)]);
  const link = (ids: string[]) => {
    const r = ids.map((id) => refs.get(id)).find(Boolean);
    if (!r) return ids.length ? { href: null, label: "Source removed" } : null;
    const where = shortLocator(r.locator);
    return { href: sourceHref(classroomId, r), label: `See in ${r.materialName}${where ? ` (${where})` : ""}` };
  };
  const transcriptById = new Map(
    bundle.events.filter((e) => e.type === "teacher_utterance").map((e) => [e.id, e.at - session.startedAt.getTime()]),
  );

  const qs = listSessionQuestions(sessionId);
  const data: ReportData = {
    mode: session.mode,
    timerMinutes: session.timerMinutes,
    startedAt: session.startedAt.toISOString(),
    overall: report.overall,
    metrics: {
      accuracy: report.accuracy,
      coverage: report.coverage,
      resolving: report.resolving < 0 ? null : report.resolving,
      clarity: report.clarity,
    },
    clarityNotes: report.clarityNotes,
    concepts: bundle.concepts.map((c) => c.snapshot.title),
    questions: qs.map((q) => {
      const st = students.get(q.studentId);
      return {
        id: q.id,
        student: st ? { name: st.name, avatar: st.avatar } : { name: "Student", avatar: { style: "blob" as const, variant: "round" as const } },
        text: q.text,
        answer: q.answerText,
        status: q.status,
        wasCalledOn: q.calledOnAt != null,
        isFollowUp: Boolean(q.parentQuestionId),
        isHint: q.isHint,
        score: q.finalScore,
        feedback: q.finalFeedback,
      };
    }),
    gaps: report.gaps.map((g) => ({
      text: g.text,
      concept: conceptTitles.get(g.conceptId) ?? "",
      subtopic: g.subtopicId ? subtopicTitles.get(g.subtopicId) ?? null : null,
      source: link(g.chunkIds),
    })),
    mistakes: report.mistakes.map((m) => ({
      statement: m.statement,
      whyWrong: m.whyWrong,
      atMs: transcriptById.get(m.eventId) ?? null,
      source: link(m.chunkIds),
    })),
  };

  return (
    <div>
      {back}
      <ReportView data={data} />
    </div>
  );
}
