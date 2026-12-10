import { notFound, redirect } from "next/navigation";
import { ExamRoom } from "@/components/exam/exam-room";
import { aiMockEnabled, examinerVoiceId } from "@/lib/server/env";
import { loadExam } from "@/lib/server/exams";
import { requireLearner } from "@/lib/server/learner";

export default async function ExamPage({ params }: PageProps<"/exam/[examId]">) {
  const { examId } = await params;
  const learner = await requireLearner();
  const bundle = loadExam(examId, learner.id);
  if (!bundle) notFound();
  if (bundle.exam.status !== "live") redirect(`/exam/${examId}/report`);
  const { exam, turns } = bundle;
  return (
    <ExamRoom
      examId={exam.id}
      items={exam.items}
      minutes={exam.minutes}
      startedAt={exam.startedAt.getTime()}
      initialTurns={turns.map((t) => ({ id: t.id, role: t.role, itemId: t.itemId, text: t.text, kind: t.kind, coaching: t.coaching }))}
      mode={exam.mode}
      initialRoadmap={exam.roadmap}
      voiceAvailable={examinerVoiceId() != null}
      mock={aiMockEnabled()}
    />
  );
}
