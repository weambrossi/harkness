"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Armchair, Pencil, Plus, Trash2 } from "lucide-react";
import { removeStudentAction, updateStudentAction } from "@/app/actions/students";
import { Avatar } from "@/components/avatars/avatar";
import { AddStudents, type PickView } from "@/components/students/add-students";
import { BLANK_STUDENT, StudentEditor } from "@/components/students/student-editor";
import { Menu, menuIconButton, menuRow } from "@/components/ui/menu";
import type { StudentSettings } from "@/lib/students/types";

export type SeatedStudent = { id: string; settings: StudentSettings };

const MAX_SHOWN = 4;

/** The class itself, peeking over the bottom edge of the start card. Opens a list to edit, remove or add students. */
export function StudentsMenu({
  classroomId,
  students,
  presets,
  saved,
}: {
  classroomId: string;
  students: SeatedStudent[];
  presets: PickView[];
  saved: PickView[];
}) {
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<SeatedStudent | null>(null);
  const [pending, start] = useTransition();
  const n = students.length;
  const shown = students.slice(0, MAX_SHOWN);
  const size = n === 1 ? 120 : n === 2 ? 104 : 84;

  return (
    <>
      {n === 0 ? (
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="mb-6 inline-flex h-14 items-center gap-2 whitespace-nowrap rounded-full bg-white px-6 text-[18px] font-semibold text-[#1b2233] transition-transform duration-150 hover:-translate-y-px sm:mb-8"
        >
          <Plus size={18} strokeWidth={2.5} aria-hidden /> Add students
        </button>
      ) : (
        <Menu
          label={`Edit your ${n} student${n === 1 ? "" : "s"}`}
          align="end"
          triggerClassName="group flex items-end gap-2 rounded-t-lg"
          trigger={
            <>
              {/* Cropped at the card's edge, as if sitting behind it. */}
              <span className="flex items-end overflow-hidden px-1 pt-2 max-sm:[zoom:0.72]" aria-hidden>
                {shown.map((s, i) => (
                  <span key={s.id} className={i ? "-ml-1" : undefined} style={{ marginBottom: -size * 0.28 }}>
                    <Avatar
                      avatar={s.settings.avatar}
                      name=""
                      size={size}
                      state={i === shown.length - 1 ? "raised" : "idle"}
                      showBadge={false}
                      bobOffset={i * 0.7}
                    />
                  </span>
                ))}
              </span>
              <span className="mb-4 flex h-11 min-w-11 items-center justify-center gap-1 rounded-full bg-white px-3 text-small font-semibold text-[#1b2233] transition-transform duration-150 group-hover:-translate-y-px">
                {n > MAX_SHOWN && <span>+{n - MAX_SHOWN}</span>}
                <Pencil size={17} strokeWidth={2} aria-hidden />
              </span>
            </>
          }
        >
          {(close) => (
            <>
              <ul className="max-h-72 overflow-y-auto">
                {students.map((s) => (
                  <li key={s.id} className="flex items-center">
                    <button
                      type="button"
                      aria-label={`Edit ${s.settings.name}`}
                      className={menuRow}
                      onClick={() => {
                        close();
                        setEditing(s);
                      }}
                    >
                      <Avatar avatar={s.settings.avatar} name="" size={34} />
                      <span className="min-w-0 flex-1 truncate">{s.settings.name}</span>
                      <Pencil size={16} strokeWidth={1.5} className="text-ink-muted" aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${s.settings.name}`}
                      disabled={pending}
                      className={menuIconButton}
                      onClick={() => start(async () => void (await removeStudentAction(classroomId, s.id)))}
                    >
                      <Trash2 size={16} strokeWidth={1.5} />
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className={menuRow}
                onClick={() => {
                  close();
                  setPicking(true);
                }}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line">
                  <Plus size={16} strokeWidth={2} aria-hidden />
                </span>
                Add students
              </button>
              <Link href={`/classrooms/${classroomId}/students`} className={menuRow}>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line">
                  <Armchair size={16} strokeWidth={2} aria-hidden />
                </span>
                See the table
              </Link>
            </>
          )}
        </Menu>
      )}

      <AddStudents classroomId={classroomId} presets={presets} saved={saved} open={picking} onClose={() => setPicking(false)} />
      <StudentEditor
        open={editing != null}
        title={`Edit ${editing?.settings.name ?? "student"}`}
        initial={editing?.settings ?? BLANK_STUDENT}
        onClose={() => setEditing(null)}
        onSave={(settings) => updateStudentAction(classroomId, editing!.id, settings)}
      />
    </>
  );
}
