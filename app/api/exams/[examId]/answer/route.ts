import { z } from "zod";
import { AiJobError } from "@/lib/server/ai/run";
import { answer, ExamError, loadExam } from "@/lib/server/exams";
import { currentLearner } from "@/lib/server/learner";

const Body = z.object({ text: z.string() });

const STATUS: Record<ExamError["code"], number> = { not_found: 404, not_live: 409, limit: 429, busy: 409, invalid: 400 };

/** The student's answer in, the examiner's next turn out. */
export async function POST(req: Request, ctx: RouteContext<"/api/exams/[examId]/answer">) {
  const learner = await currentLearner();
  if (!learner) return Response.json({ error: "Join the class first." }, { status: 401 });
  const { examId } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Bad request" }, { status: 400 });

  try {
    const turns = await answer(examId, learner.id, body.data.text);
    const roadmap = loadExam(examId, learner.id)?.exam.roadmap ?? [];
    return Response.json({ turns, roadmap });
  } catch (error) {
    if (error instanceof ExamError) return Response.json({ error: error.message, code: error.code }, { status: STATUS[error.code] });
    if (error instanceof AiJobError) {
      return Response.json({ error: "The examiner didn't respond. Your answer was saved; send it again.", code: "ai" }, { status: 502 });
    }
    console.error("[answer]", error);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
}
