"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import { Bookmark, Loader2, Pencil, Plus, Sparkles, Trash2, UserPlus } from "lucide-react";
import {
  removeStudentAction,
  saveToLibraryAction,
  seatCustomAction,
  seatDefaultClassAction,
  seatPresetAction,
  seatSavedAction,
  updateStudentAction,
} from "@/app/actions/students";
import { Avatar } from "@/components/avatars/avatar";
import { HarknessTable } from "@/components/classroom/harkness-table";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, Panel } from "@/components/shell/page-container";
import { BLANK_STUDENT, StudentEditor } from "./student-editor";
import { PERSONA_LABELS, levelLabel, type AvatarSpec, type Persona, type StudentSettings } from "@/lib/students/types";
import type { StudentBrief } from "@/lib/students/brief";

type BriefState = { status: "ready" | "stale" | "pending" | "failed" | "missing"; content: StudentBrief | null };
type SeatedView = { id: string; settings: StudentSettings; brief: BriefState };
type PickView = { id: string; name: string; avatar: AvatarSpec; persona: Persona; knowledgeLevel: number; personaNotes: string };

const icon = { size: 14, strokeWidth: 1.5 } as const;

function BriefLabel({ status }: { status: BriefState["status"] }) {
  if (status === "ready") return null;
  if (status === "failed") return <span className="text-small text-danger">Brief failed · will retry</span>;
  return (
    <span className="flex items-center gap-1 text-small text-ink-muted">
      <Loader2 size={12} className="animate-spin" /> Preparing…
    </span>
  );
}

export function StudentsManager({
  classroomId,
  students,
  presets,
  saved,
  debug,
}: {
  classroomId: string;
  students: SeatedView[];
  presets: PickView[];
  saved: PickView[];
  debug: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<SeatedView | null>(null);
  const [creating, setCreating] = useState(false);
  const [flash, setFlash] = useState<string>();

  // Refresh while briefs are being written.
  const working = students.some((s) => s.brief.status !== "ready" && s.brief.status !== "failed");
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => router.refresh(), 2000);
    return () => clearInterval(t);
  }, [working, router]);

  const act = (fn: () => Promise<unknown>) => start(async () => void (await fn()));

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-lg">
        <HarknessTable
          students={students.map((s) => ({ id: s.id, name: s.settings.name, avatar: s.settings.avatar }))}
          avatarSize={72}
          className="mx-auto max-w-[720px]"
        />
      </div>

      <div className="flex items-center justify-between">
        <p className="text-small text-ink-muted">
          {students.length === 0
            ? "No students seated yet."
            : `${students.length} student${students.length === 1 ? "" : "s"} at the table. 3–5 works well.`}
        </p>
        <div className="flex gap-2">
          {students.length === 0 && (
            <Button variant="primary" onClick={() => act(() => seatDefaultClassAction(classroomId))} disabled={pending}>
              <Sparkles {...icon} /> Seat a default class
            </Button>
          )}
          <Button variant="secondary" onClick={() => setPicking(true)}>
            <UserPlus {...icon} /> Add students
          </Button>
        </div>
      </div>

      {students.length === 0 ? (
        <Panel>
          <EmptyState title="An empty table">
            Seat the default class in one click, or pick students yourself. Each one gets a brief describing what
            they know and what confuses them about your material.
          </EmptyState>
        </Panel>
      ) : (
        <Panel className="divide-y divide-line">
          {students.map((s) => (
            <div key={s.id} className="flex flex-col gap-3 px-4 py-3">
              <div className="flex items-center gap-4">
                <Avatar avatar={s.settings.avatar} name={s.settings.name} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{s.settings.name}</p>
                  <p className="text-small text-ink-muted">
                    {PERSONA_LABELS[s.settings.persona]} · {levelLabel(s.settings.knowledgeLevel)}
                    {!s.settings.voiceId && " · Text only"}
                  </p>
                </div>
                <BriefLabel status={s.brief.status} />
                <div className="flex gap-0.5">
                  <Button variant="text" size="sm" onClick={() => setEditing(s)}>
                    <Pencil {...icon} /> Edit
                  </Button>
                  <button
                    type="button"
                    aria-label={`Remove ${s.settings.name}`}
                    onClick={() => act(() => removeStudentAction(classroomId, s.id))}
                    className="rounded-md p-1.5 text-ink-muted hover:bg-panel-hover hover:text-ink"
                  >
                    <Trash2 {...icon} />
                  </button>
                </div>
              </div>
              {debug && (
                <details className="rounded-md border border-line bg-paper px-3 py-2 text-small">
                  <summary className="cursor-pointer text-label text-ink-muted">Brief (debug) · {s.brief.status}</summary>
                  {s.brief.content ? (
                    <div className="mt-2 flex flex-col gap-2">
                      <p>
                        <strong className="font-medium">Digest:</strong> {s.brief.content.digest}
                      </p>
                      <div>
                        <strong className="font-medium">Knows:</strong>
                        <ul className="list-disc pl-5">
                          {s.brief.content.knows.map((k, i) => (
                            <li key={i}>{k.note}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <strong className="font-medium">Confused about:</strong>
                        <ul className="list-disc pl-5">
                          {s.brief.content.confusedAbout.map((k, i) => (
                            <li key={i}>{k.confusion}</li>
                          ))}
                        </ul>
                      </div>
                      <p>
                        <strong className="font-medium">Question style:</strong> {s.brief.content.questionStyle}
                      </p>
                      <div>
                        <strong className="font-medium">Sample questions:</strong>
                        <ul className="list-disc pl-5">
                          {s.brief.content.sampleQuestions.map((q, i) => (
                            <li key={i}>{q}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-ink-muted">No brief yet.</p>
                  )}
                </details>
              )}
            </div>
          ))}
        </Panel>
      )}

      {flash && <p className="text-small text-ink-muted">{flash}</p>}

      <Dialog open={picking} onClose={() => setPicking(false)} title="Add students" className="w-[min(94vw,640px)]">
        <div className="flex flex-col gap-5">
          <section className="flex flex-col gap-2">
            <h3 className="text-label text-ink-muted">Presets</h3>
            <div className="grid grid-cols-2 items-start gap-2 sm:grid-cols-3">
              {presets.map((p) => (
                <PickCard key={p.id} p={p} onPick={() => act(() => seatPresetAction(classroomId, p.id))} />
              ))}
            </div>
          </section>
          {saved.length > 0 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-label text-ink-muted">Your saved students</h3>
              <div className="grid grid-cols-2 items-start gap-2 sm:grid-cols-3">
                {saved.map((p) => (
                  <PickCard key={p.id} p={p} onPick={() => act(() => seatSavedAction(classroomId, p.id))} />
                ))}
              </div>
            </section>
          )}
          <div className="flex justify-between">
            <Button
              variant="secondary"
              onClick={() => {
                setPicking(false);
                setCreating(true);
              }}
            >
              <Plus {...icon} /> New student
            </Button>
            <Button variant="primary" onClick={() => setPicking(false)}>
              Done
            </Button>
          </div>
        </div>
      </Dialog>

      <StudentEditor
        open={editing != null}
        title={`Edit ${editing?.settings.name ?? "student"}`}
        initial={editing?.settings ?? BLANK_STUDENT}
        onClose={() => setEditing(null)}
        onSave={(settings) => updateStudentAction(classroomId, editing!.id, settings)}
        extraAction={
          editing && (
            <Button
              variant="text"
              size="sm"
              onClick={() => {
                const name = editing.settings.name;
                act(async () => {
                  await saveToLibraryAction(classroomId, editing.id);
                  setFlash(`${name} saved to your students.`);
                });
              }}
            >
              <Bookmark {...icon} /> Save to my students
            </Button>
          )
        }
      />
      <StudentEditor
        open={creating}
        title="New student"
        initial={BLANK_STUDENT}
        onClose={() => setCreating(false)}
        onSave={(settings) => seatCustomAction(classroomId, settings)}
        saveLabel="Seat student"
      />
    </div>
  );
}

function PickCard({ p, onPick }: { p: PickView; onPick: () => void }) {
  const [added, setAdded] = useState(0);
  const [open, setOpen] = useState(false);
  const notesId = useId();
  const notes = p.personaNotes.trim();
  return (
    <div className="flex flex-col rounded-md border border-line bg-panel transition-colors duration-150 has-[button:first-child:hover]:bg-panel-hover">
      <button
        type="button"
        onClick={() => {
          onPick();
          setAdded((n) => n + 1);
        }}
        className="flex items-center gap-2 rounded-md p-2 text-left"
      >
        <Avatar avatar={p.avatar} name={p.name} size={36} />
        <span className="min-w-0">
          <span className="block truncate font-medium">
            {p.name}
            {added > 0 && <span className="ml-1 text-small text-ink-muted">✓{added > 1 ? `×${added}` : ""}</span>}
          </span>
          <span className="block text-small text-ink-muted">
            {PERSONA_LABELS[p.persona]} · {levelLabel(p.knowledgeLevel)}
          </span>
        </span>
      </button>
      {notes && (
        <div className="px-2 pb-2">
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
