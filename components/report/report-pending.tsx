"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { retryReportAction } from "@/app/actions/exams";
import { Button } from "@/components/ui/button";

/** Shown while the feedback is being written; refreshes until it's ready. */
export function ReportPending({ examId, failed, error }: { examId: string; failed: boolean; error: string | null }) {
  const router = useRouter();
  useEffect(() => {
    if (failed) return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [failed, router]);

  if (failed) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-body text-danger">{error ?? "Couldn't write the feedback."}</p>
        <form action={retryReportAction.bind(null, examId)}>
          <Button type="submit" variant="primary">
            Try again
          </Button>
        </form>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="anim-pulse text-body">Reading back through your answers…</p>
      <p className="text-small text-ink-muted">This takes up to a minute. While you wait: which answer would you most like to have back?</p>
    </div>
  );
}
