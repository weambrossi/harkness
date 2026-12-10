"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { AiJobError } from "@/lib/server/ai/run";
import { CorpusMissingError } from "@/lib/server/course/corpus";
import { MissingEnvError } from "@/lib/server/env";
import { endExam, ExamError, startExam, writeReport } from "@/lib/server/exams";
import { requireLearner } from "@/lib/server/learner";

export type StartState = { error?: string };

function friendly(error: unknown): string {
  if (error instanceof ExamError) return error.message;
  if (error instanceof MissingEnvError) return "The examiner isn't set up yet (no AI key on the server).";
  if (error instanceof CorpusMissingError) return "The course texts haven't been loaded on the server yet.";
  if (error instanceof AiJobError) return "The examiner didn't respond. Try again in a moment.";
  console.error("[exam]", error);
  return "Something went wrong. Try again.";
}

export async function startExamAction(_prev: StartState, form: FormData): Promise<StartState> {
  const learner = await requireLearner();
  let examId: string;
  try {
    examId = await startExam(learner, {
      itemIds: form.getAll("itemIds").map(String),
      minutes: Number(form.get("minutes")),
      mode: form.get("mode") === "exam" ? "exam" : "coach",
    });
  } catch (error) {
    return { error: friendly(error) };
  }
  redirect(`/exam/${examId}`);
}

export async function endExamAction(examId: string) {
  const learner = await requireLearner();
  endExam(examId, learner.id);
  after(() => writeReport(examId, learner.id));
  redirect(`/exam/${examId}/report`);
}

export async function retryReportAction(examId: string) {
  const learner = await requireLearner();
  after(() => writeReport(examId, learner.id));
  redirect(`/exam/${examId}/report`);
}
