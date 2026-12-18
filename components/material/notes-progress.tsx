"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { retryNotesAction } from "@/app/actions/material";
import type { ProgressLine } from "@/lib/material/notes";
import { ProgressLog } from "./progress-log";

/** Shown on a file's page until its outline exists: the live log, or a way to try again. */
export function NotesProgress({ classroomId, materialId, lines }: { classroomId: string; materialId: string; lines: ProgressLine[] | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const running = lines != null;

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => router.refresh(), 1000);
    return () => clearInterval(t);
  }, [running, router]);

  if (running) return <ProgressLog lines={lines} className="bg-panel" />;
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-body text-ink-muted">This file doesn’t have an outline yet. The last try didn’t work.</p>
      <Button variant="primary" disabled={pending} onClick={() => start(() => retryNotesAction(classroomId, materialId))}>
        Write the outline
      </Button>
    </div>
  );
}
