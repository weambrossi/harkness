import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { hideSetupChecklistAction } from "@/app/actions/classrooms";
import { Panel } from "@/components/shell/page-container";
import { Button, buttonVariants } from "@/components/ui/button";
import type { SetupStep } from "@/lib/classrooms/setup";
import { cn } from "@/lib/utils";

const COPY: Record<SetupStep["key"], { title: string; body: string; action?: string; tab?: string }> = {
  create: { title: "Create classroom", body: "Done. Rename it any time." },
  material: {
    title: "Add learning material",
    body: "Slides, readings or notes. Harkness pulls out the concepts students will ask about.",
    action: "Add material",
    tab: "material",
  },
  students: {
    title: "Add students",
    body: "Choose who sits at the table. You need at least one to start a session.",
    action: "Add students",
    tab: "students",
  },
};

/**
 * Independent setup tasks for a new classroom: material and students can be
 * done in either order, or later. The layout stops rendering it once every
 * step is done or the teacher hides it.
 */
export function SetupChecklist({ classroomId, steps }: { classroomId: string; steps: SetupStep[] }) {
  const done = steps.filter((s) => s.done).length;
  const headingId = `setup-${classroomId}`;

  return (
    <Panel className="mt-6 p-5">
      <section aria-labelledby={headingId}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 id={headingId} className="text-h3 text-ink">
              Finish setting up
            </h2>
            <p className="text-small text-ink-muted">
              {done} of {steps.length} complete · You can finish these later.
            </p>
          </div>
          <form action={hideSetupChecklistAction.bind(null, classroomId)}>
            <Button type="submit" variant="text" size="sm">
              Hide checklist
            </Button>
          </form>
        </div>

        <div className="mt-3 flex gap-1" aria-hidden>
          {steps.map((s) => (
            <span key={s.key} className={cn("h-1 flex-1 rounded-full", s.done ? "bg-ink" : "bg-line")} />
          ))}
        </div>

        <ol className="mt-4 grid gap-4 md:grid-cols-3 md:gap-6">
          {steps.map((s) => {
            const copy = COPY[s.key];
            return (
              <li key={s.key} className="flex min-w-0 gap-3">
                <span
                  className={cn(
                    "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border",
                    s.done ? "border-transparent bg-ink text-paper" : "border-ink-faint",
                  )}
                  aria-hidden
                >
                  {s.done && <Check size={14} strokeWidth={3} />}
                </span>
                <div className="flex min-w-0 flex-col items-start gap-1">
                  <h3 className={cn("text-body font-medium", s.done ? "text-ink-muted" : "text-ink")}>
                    {copy.title}
                    <span className="sr-only">{s.done ? " (complete)" : " (not done yet)"}</span>
                  </h3>
                  <p className="text-small text-ink-muted">{s.done && copy.tab ? "Done. You can add more any time." : copy.body}</p>
                  {!s.done && copy.action && copy.tab && (
                    <Link
                      href={`/classrooms/${classroomId}/${copy.tab}`}
                      className={buttonVariants({ variant: "secondary", size: "sm", className: "mt-1" })}
                    >
                      {copy.action} <ArrowRight size={14} aria-hidden />
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </Panel>
  );
}
