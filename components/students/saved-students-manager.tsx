"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { createSavedStudentAction, deleteSavedStudentAction, updateSavedStudentAction } from "@/app/actions/students";
import { Avatar } from "@/components/avatars/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/shell/page-container";
import { BLANK_STUDENT, StudentEditor } from "./student-editor";
import { PERSONA_LABELS, levelLabel, type StudentSettings } from "@/lib/students/types";

type SavedView = { id: string; settings: StudentSettings };
const icon = { size: 14, strokeWidth: 1.5 } as const;

/** The Teacher's reusable student library (SPEC §2). Seat them from any classroom's Students tab. */
export function SavedStudentsManager({ saved }: { saved: SavedView[] }) {
  const [editing, setEditing] = useState<SavedView | null>(null);
  const [creating, setCreating] = useState(false);
  const [, start] = useTransition();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button variant="secondary" onClick={() => setCreating(true)}>
          <Plus {...icon} /> New student
        </Button>
      </div>
      {saved.length === 0 ? (
        <Panel>
          <EmptyState title="No saved students yet">
            Customize a student in any classroom and choose “Save to my students”, or make one here. Saved students
            can be seated in any classroom.
          </EmptyState>
        </Panel>
      ) : (
        <Panel className="divide-y divide-line">
          {saved.map((s) => (
            <div key={s.id} className="flex items-center gap-4 px-4 py-3">
              <Avatar avatar={s.settings.avatar} name={s.settings.name} size={44} />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{s.settings.name}</p>
                <p className="text-small text-ink-muted">
                  {PERSONA_LABELS[s.settings.persona]} · {levelLabel(s.settings.knowledgeLevel)}
                </p>
              </div>
              <Button variant="text" size="sm" onClick={() => setEditing(s)}>
                <Pencil {...icon} /> Edit
              </Button>
              <button
                type="button"
                aria-label={`Delete ${s.settings.name}`}
                onClick={() => start(() => deleteSavedStudentAction(s.id))}
                className="rounded-md p-1.5 text-ink-muted hover:bg-panel-hover hover:text-ink"
              >
                <Trash2 {...icon} />
              </button>
            </div>
          ))}
        </Panel>
      )}
      <StudentEditor
        open={editing != null}
        title={`Edit ${editing?.settings.name ?? "student"}`}
        initial={editing?.settings ?? BLANK_STUDENT}
        onClose={() => setEditing(null)}
        onSave={(settings) => updateSavedStudentAction(editing!.id, settings)}
      />
      <StudentEditor
        open={creating}
        title="New saved student"
        initial={BLANK_STUDENT}
        onClose={() => setCreating(false)}
        onSave={(settings) => createSavedStudentAction(settings)}
        saveLabel="Save student"
      />
    </div>
  );
}
