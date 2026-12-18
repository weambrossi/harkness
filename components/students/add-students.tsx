"use client";

import { useId, useState, useTransition } from "react";
import { Camera, Plus } from "lucide-react";
import { seatStudentsAction, type SeatPick } from "@/app/actions/students";
import { Avatar } from "@/components/avatars/avatar";
import { MarkerCheck } from "@/components/stationery/marker-check";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/form";
import { BLANK_STUDENT, StudentEditor } from "./student-editor";
import { PERSONA_LABELS, StudentSettingsSchema, levelLabel, type StudentSettings } from "@/lib/students/types";
import { cn } from "@/lib/utils";

export type PickView = Pick<StudentSettings, "name" | "avatar" | "persona" | "knowledgeLevel" | "personaNotes"> & {
  id: string;
};

type Draft = { id: string; settings: StudentSettings };

/**
 * "Who's in your class?": tap students to pick them, or make your own, then
 * seat everyone at once. Used by the setup checklist and the Students tab.
 */
export function AddStudents({
  classroomId,
  presets,
  saved,
  open,
  onClose,
  onSeated,
}: {
  classroomId: string;
  presets: PickView[];
  saved: PickView[];
  open: boolean;
  onClose: () => void;
  onSeated?: () => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  // Students made here wait in the picker until the class is seated.
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [blank, setBlank] = useState<StudentSettings | null>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  function seat() {
    const picks = picked.flatMap((id): SeatPick[] => {
      const draft = drafts.find((d) => d.id === id);
      if (draft) return [{ source: "custom", settings: draft.settings }];
      if (saved.some((s) => s.id === id)) return [{ source: "saved", sourceId: id }];
      return presets.some((p) => p.id === id) ? [{ source: "preset", sourceId: id }] : [];
    });
    setError(undefined);
    start(async () => {
      const res = await seatStudentsAction(classroomId, picks).catch(() => ({
        error: "Couldn't add your students. Check Harkness is still running and try again.",
      }));
      if (res.error) return setError(res.error);
      setPicked([]);
      setDrafts([]);
      onClose();
      onSeated?.();
    });
  }

  const card = (p: PickView) => <PickCard key={p.id} p={p} picked={picked.includes(p.id)} onToggle={() => toggle(p.id)} />;
  const grid = "grid grid-cols-2 items-start gap-3 sm:grid-cols-3";
  const n = picked.length;

  return (
    <>
      <Dialog open={open && !blank} onClose={() => !blank && onClose()} title="Who's in your class?" className="w-[min(94vw,640px)]">
        <div className="flex flex-col gap-5">
          <div className={grid}>
            {presets.map(card)}
            {drafts.map((d) => card({ id: d.id, ...d.settings }))}
            <button
              type="button"
              onClick={() => setBlank({ ...BLANK_STUDENT })}
              className="group flex min-h-40 flex-col items-center justify-center gap-2 self-stretch rounded-lg border-2 border-dashed border-ink-faint p-3 text-center transition-colors duration-150 hover:border-ink hover:bg-panel-hover"
            >
              <span className="chip relative h-14 w-14" style={{ "--chip": "var(--pop-lavender)" } as React.CSSProperties}>
                <Plus size={26} strokeWidth={2.5} aria-hidden />
                <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-panel text-ink">
                  <Camera size={13} aria-hidden />
                </span>
              </span>
              <span className="font-display text-h3">Make your own</span>
              <span className="text-small text-ink-muted">Your photo, your personality</span>
            </button>
          </div>

          {saved.length > 0 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-h3">Your saved students</h3>
              <div className={grid}>{saved.map(card)}</div>
            </section>
          )}

          <FieldError>{error}</FieldError>
          <div className="sticky bottom-0 -mx-6 -mb-6 flex justify-end border-t border-line bg-panel px-6 py-4">
            <Button variant="primary" size="lg" onClick={seat} disabled={n === 0 || pending}>
              {pending ? "Finding seats…" : n === 0 ? "Pick a student" : `Seat ${n} student${n === 1 ? "" : "s"}`}
            </Button>
          </div>
        </div>
      </Dialog>

      <StudentEditor
        open={open && blank != null}
        title="Make your own student"
        initial={blank ?? BLANK_STUDENT}
        onClose={() => setBlank(null)}
        onSave={async (settings) => {
          const parsed = StudentSettingsSchema.safeParse(settings);
          if (!parsed.success) return { error: parsed.error.issues[0]?.message };
          const id = `draft-${crypto.randomUUID()}`;
          setDrafts((d) => [...d, { id, settings: parsed.data }]);
          setPicked((p) => [...p, id]);
        }}
        saveLabel="Add to class"
      />
    </>
  );
}

function PickCard({ p, picked, onToggle }: { p: PickView; picked: boolean; onToggle: () => void }) {
  const [open, setOpen] = useState(false);
  const notesId = useId();
  const notes = p.personaNotes.trim();
  return (
    <div
      className={cn(
        "relative flex min-h-40 flex-col rounded-lg border-2 transition-colors duration-150",
        picked ? "border-ink bg-panel-hover" : "border-line bg-panel has-[button:first-child:hover]:bg-panel-hover",
      )}
    >
      <button
        type="button"
        aria-pressed={picked}
        onClick={onToggle}
        className={cn("flex flex-1 flex-col items-center rounded-lg px-2 pt-4 text-center", notes ? "pb-1" : "pb-4")}
      >
        {/* Picked students put their hand up. */}
        <Avatar avatar={p.avatar} name="" state={picked ? "raised" : "idle"} showBadge={false} size={60} />
        <span className="mt-2 block max-w-full truncate font-display text-h3">{p.name}</span>
        <span className="block text-small text-ink-muted">
          {PERSONA_LABELS[p.persona]} · {levelLabel(p.knowledgeLevel)}
        </span>
        <MarkerCheck checked={picked} size={22} className={cn("absolute right-3 top-3", !picked && "opacity-40")} />
      </button>
      {notes && (
        <div className="px-3 pb-3 text-center">
          {open && (
            <p id={notesId} className="mb-1 break-words text-small text-ink-muted">
              {notes}
            </p>
          )}
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? notesId : undefined}
            onClick={() => setOpen((v) => !v)}
            className="text-small font-medium text-ink underline decoration-ink-faint underline-offset-2 hover:decoration-ink"
          >
            {open ? "Show less" : "Read more"}
            <span className="sr-only"> about {p.name}</span>
          </button>
        </div>
      )}
    </div>
  );
}
