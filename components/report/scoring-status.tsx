"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { retryScoringAction } from "@/app/actions/reports";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/shell/page-container";

/** Report placeholder while scoring runs, or the retry state if it failed (T5.2). */
export function ScoringStatus({
  status,
  error,
  sessionId,
}: {
  status: "live" | "scoring" | "failed";
  error?: string | null;
  sessionId: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  useEffect(() => {
    if (status !== "scoring") return;
    const t = setInterval(() => router.refresh(), 2000);
    return () => clearInterval(t);
  }, [status, router]);

  if (status === "live") {
    return (
      <Panel>
        <EmptyState
          title="Class is still in session"
          action={
            <Link href={`/live/${sessionId}`} className={buttonVariants({ variant: "primary" })}>
              Back to the class
            </Link>
          }
        />
      </Panel>
    );
  }

  if (status === "failed") {
    return (
      <Panel>
        <EmptyState
          title="Scoring didn't finish"
          action={
            <Button variant="primary" disabled={pending} onClick={() => start(() => retryScoringAction(sessionId))}>
              <RotateCcw size={14} strokeWidth={1.5} /> Try again
            </Button>
          }
        >
          {error ?? "Something went wrong while grading this session."}
        </EmptyState>
      </Panel>
    );
  }

  return (
    <Panel>
      <EmptyState title="Grading your class…">
        <span className="flex items-center justify-center gap-2">
          <Loader2 size={14} className="animate-spin" /> Checking what you said against your material. This takes a
          moment.
        </span>
      </EmptyState>
    </Panel>
  );
}
