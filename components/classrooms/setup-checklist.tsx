"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { hideSetupChecklistAction } from "@/app/actions/classrooms";
import { Avatar } from "@/components/avatars/avatar";
import { BoardDoodle, BookDoodle } from "@/components/stationery/doodles";
import { MarkerCheck } from "@/components/stationery/marker-check";
import { StickyNote } from "@/components/stationery/sticky-note";
import { AddMaterial } from "@/components/material/add-material";
import { AddStudents, type PickView } from "@/components/students/add-students";
import { Button } from "@/components/ui/button";
import type { SetupStep } from "@/lib/classrooms/setup";
import { cn } from "@/lib/utils";

/**
 * Setup cards for a new classroom: material and students can be done in either
 * order, or later. Each to-do is one big button. The layout stops rendering it
 * once every step is done or the teacher hides it.
 */
export function SetupChecklist({
  classroomId,
  steps,
  presets,
  saved,
}: {
  classroomId: string;
  steps: SetupStep[];
  presets: PickView[];
  saved: PickView[];
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [picking, setPicking] = useState(false);
  const isDone = (key: SetupStep["key"]) => steps.some((s) => s.key === key && s.done);
  const headingId = `setup-${classroomId}`;

  return (
    <section aria-labelledby={headingId} className="mt-8">
      <div className="flex items-center justify-between gap-4">
        <h2 id={headingId} className="text-h2 text-ink">
          Get your classroom ready
        </h2>
        <form action={hideSetupChecklistAction.bind(null, classroomId)}>
          <Button type="submit" variant="text" size="sm">
            Hide<span className="sr-only"> setup checklist</span>
          </Button>
        </form>
      </div>

      <ol className="mt-3 grid gap-3 sm:grid-cols-3 sm:gap-4">
        <li className="min-w-0">
          <SetupCard color="#FFE45C" done title="Create classroom" art={<BoardDoodle />} />
        </li>
        <li className="min-w-0">
          <SetupCard
            color="#8EC5FF"
            done={isDone("material")}
            title="Add learning material"
            art={<BookDoodle />}
            onClick={() => setAdding(true)}
          />
        </li>
        <li className="min-w-0">
          <SetupCard
            color="#FF94C2"
            done={isDone("students")}
            title="Add students"
            art={
              <span className="flex items-end -space-x-2" aria-hidden>
                <Avatar avatar={{ style: "blob", variant: "round" }} name="" size={46} />
                <Avatar avatar={{ style: "blob", variant: "tall" }} name="" size={58} state="raised" showBadge={false} bobOffset={1} />
                <Avatar avatar={{ style: "blob", variant: "bean" }} name="" size={46} state="happy" bobOffset={2} />
              </span>
            }
            onClick={() => setPicking(true)}
          />
        </li>
      </ol>

      <AddMaterial classroomId={classroomId} open={adding} onClose={() => setAdding(false)} />
      <AddStudents
        classroomId={classroomId}
        presets={presets}
        saved={saved}
        open={picking}
        onClose={() => setPicking(false)}
        onSeated={() => router.push(`/classrooms/${classroomId}/students`)}
      />
    </section>
  );
}

/** A colour card with a marker checkbox. With `onClick`, the whole card is the button. */
function SetupCard({
  color,
  title,
  done,
  art,
  onClick,
}: {
  color: string;
  title: string;
  done: boolean;
  art: ReactNode;
  onClick?: () => void;
}) {
  const content = (
    <>
      <MarkerCheck checked={done} size={38} className="sm:self-start" />
      <span className="order-2 flex shrink-0 justify-end max-sm:[zoom:0.7] sm:order-none sm:col-span-2 sm:h-[76px] sm:items-start">{art}</span>
      <span className="min-w-0 flex-1 sm:col-span-2 font-display text-[18px] font-semibold leading-6 tracking-[-0.015em]">
        {title}
        {done && <span className="sr-only"> (done)</span>}
      </span>
      {onClick ? (
        <span className="order-3 flex h-8 w-8 shrink-0 items-center justify-center justify-self-end rounded-full bg-white sm:order-none">
          <Plus size={18} strokeWidth={2.5} aria-hidden />
        </span>
      ) : (
        <span className="hidden h-8 sm:block" />
      )}
    </>
  );
  // Always black marker, even in a classroom whose own colour needs white ink.
  const style = { "--sticky-ink": "#1b2233", "--doodle-fill": "#ffffff" } as React.CSSProperties;
  const className = cn(
    "w-full p-4 text-left",
    // Phones: one short row. Wider: check and art on top, title and + below.
    "flex items-center gap-3 sm:grid sm:grid-cols-[auto_1fr_auto] sm:gap-x-2",
  );

  return onClick ? (
    <StickyNote as="button" type="button" seed={title} color={color} style={style} className={className} onClick={onClick}>
      {content}
    </StickyNote>
  ) : (
    <div
      className={cn("sticky-note sticky-note-still", className)}
      style={{ ...style, "--card": color } as React.CSSProperties}
    >
      {content}
    </div>
  );
}
