import Link from "next/link";
import type { Exam, Turn } from "@/db/schema";
import { QUESTION_TYPE_LABELS, type ExamReport, type Rating } from "@/lib/exam/report";
import { Panel } from "@/components/shell/page-container";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const RATING: Record<Rating, { label: string; className: string }> = {
  strong: { label: "Strong", className: "bg-[#9FE8C8] text-sticky-ink" },
  okay: { label: "Okay", className: "bg-[#FFE45C] text-sticky-ink" },
  weak: { label: "Needs work", className: "bg-[#FF9F8A] text-sticky-ink" },
  not_reached: { label: "Not reached", className: "border border-line text-ink-muted" },
};

function RatingTag({ rating }: { rating: Rating }) {
  const r = RATING[rating];
  return <span className={cn("shrink-0 rounded-sm px-1.5 py-0.5 text-small font-medium", r.className)}>{r.label}</span>;
}

/** Feedback after a practice exam: per item, with passages to reread and questions to think about (no model answers). */
export function ReportView({ exam, turns, report }: { exam: Exam; turns: Turn[]; report: ExamReport }) {
  const byId = new Map(report.items.map((i) => [i.itemId, i]));
  return (
    <div className="flex flex-col gap-10">
      <section>
        <p className="max-w-2xl text-body">{report.summary}</p>
        {report.nextTime.length > 0 && (
          <div className="mt-6">
            <h2 className="mb-2 text-h3">Before the real exam</h2>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-body">
              {report.nextTime.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-h3">Your items</h2>
        {exam.items.map((item, n) => {
          const fb = byId.get(item.id);
          return (
            <Panel key={item.id} className="p-5">
              <div className="mb-3 flex items-start gap-3">
                <span className="text-body text-ink-muted">{n + 1}.</span>
                <h3 className="flex-1 text-body font-medium">{item.title}</h3>
                <RatingTag rating={fb?.rating ?? "not_reached"} />
              </div>
              {fb && fb.rating !== "not_reached" ? (
                <div className="flex flex-col gap-4 pl-6">
                  <List title="What worked" items={fb.strengths} />
                  <List title="Where it got thin" items={fb.gaps} />
                  {fb.reread.length > 0 && (
                    <div>
                      <p className="mb-1 text-label text-ink-muted">Go back to</p>
                      <ul className="flex flex-col gap-1 text-body">
                        {fb.reread.map((r, i) => (
                          <li key={i}>
                            <span className="font-medium">{r.passage}</span>: {r.why}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <List title="Think about" items={fb.questionsToThinkAbout} />
                </div>
              ) : (
                <div className="pl-6">
                  <List title="Think about" items={fb?.questionsToThinkAbout ?? []} />
                </div>
              )}
            </Panel>
          );
        })}
      </section>

      {report.questionTypes.length > 0 && (
        <section>
          <h2 className="mb-3 text-h3">By kind of question</h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
            {report.questionTypes.map((q) => (
              <li key={q.type} className="flex items-start gap-3 px-4 py-3">
                <span className="w-40 shrink-0 text-body font-medium">{QUESTION_TYPE_LABELS[q.type]}</span>
                <span className="flex-1 text-body text-ink-muted">{q.note}</span>
                <RatingTag rating={q.rating} />
              </li>
            ))}
          </ul>
          {report.general && <p className="mt-4 text-body">{report.general}</p>}
        </section>
      )}

      <details className="rounded-lg border border-line bg-panel">
        <summary className="cursor-pointer px-4 py-3 text-body font-medium">Transcript</summary>
        <div className="flex flex-col gap-3 border-t border-line px-4 py-4">
          {turns.map((t) => (
            <p key={t.id} className="text-body">
              <span className="font-medium">{t.role === "examiner" ? "Examiner" : "You"}:</span> <span className={t.role === "examiner" ? "text-ink-muted" : ""}>{t.text}</span>
            </p>
          ))}
        </div>
      </details>

      <div>
        <Link href="/practice" className={buttonVariants({ variant: "primary" })}>
          Practise again
        </Link>
      </div>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="mb-1 text-label text-ink-muted">{title}</p>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-body">
        {items.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
    </div>
  );
}
