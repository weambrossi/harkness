"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { RotateCcw } from "lucide-react";
import { retryScoringAction } from "@/app/actions/reports";
import { Button, buttonVariants } from "@/components/ui/button";
import { Grading, type GradingStudent } from "./grading";
import { EmptyState, Panel } from "@/components/shell/page-container";

/** Report placeholder while scoring runs, or the retry state if it failed (T5.2). */
export function ScoringStatus({
  status,
  error,
  sessionId,
  students = [],
  askers = [],
}: {
  status: "live" | "scoring" | "failed";
  error?: string | null;
  sessionId: string;
  students?: GradingStudent[];
  /** Ids of the students who got to ask something. */
  askers?: string[];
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
          title="Your class is saved"
          action={
            <Button variant="primary" disabled={pending} onClick={() => start(() => retryScoringAction(sessionId))}>
              <RotateCcw size={14} strokeWidth={1.5} /> Score it now
            </Button>
          }
        >
          {error ?? "It just hasn't been graded yet."}
        </EmptyState>
      </Panel>
    );
  }

  return <Grading students={students} askers={askers} />;
}
