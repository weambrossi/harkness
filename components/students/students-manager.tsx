"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Bookmark, Loader2, Pencil, Sparkles, Trash2, UserPlus } from "lucide-react";
import {
  removeStudentAction,
  saveToLibraryAction,
  seatDefaultClassAction,
  updateStudentAction,
} from "@/app/actions/students";
import { Avatar } from "@/components/avatars/avatar";
import { HarknessTable } from "@/components/classroom/harkness-table";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/shell/page-container";
import { AddStudents, type PickView } from "./add-students";
import { BLANK_STUDENT, StudentEditor } from "./student-editor";
import { PERSONA_LABELS, levelLabel, type StudentSettings } from "@/lib/students/types";
import type { StudentBrief } from "@/lib/students/brief";

type BriefState = { status: "ready" | "stale" | "pending" | "failed" | "missing"; content: StudentBrief | null };
type SeatedView = { id: string; settings: StudentSettings; brief: BriefState };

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

      {students.length === 0 ? (
        <div className="order-first flex flex-col items-center gap-4 pt-4 text-center">
          <p className="text-h2">Nobody&apos;s here yet</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" onClick={() => setPicking(true)}>
              <UserPlus {...icon} /> Pick students
            </Button>
            <Button variant="secondary" onClick={() => act(() => seatDefaultClassAction(classroomId))} disabled={pending}>
              <Sparkles {...icon} /> Use a ready-made class of 4
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-4">
          <p className="text-small text-ink-muted">
            {`${students.length} student${students.length === 1 ? "" : "s"} at the table. 3–5 works well.`}
          </p>
          <Button variant="primary" onClick={() => setPicking(true)}>
            <UserPlus {...icon} /> Add students
          </Button>
        </div>
      )}

      {students.length > 0 && (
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

      <AddStudents
        classroomId={classroomId}
        presets={presets}
        saved={saved}
        open={picking}
        onClose={() => setPicking(false)}
      />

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
    </div>
  );
}
