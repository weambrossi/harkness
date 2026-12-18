"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Ellipsis, Pencil, Trash2, Users } from "lucide-react";
import { deleteClassroomAction, renameClassroomAction } from "@/app/actions/classrooms";
import { Highlighter } from "@/components/stationery/highlighter";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { FieldError, Input } from "@/components/ui/form";
import { Menu, menuRow } from "@/components/ui/menu";

/** Titles of the pages inside a classroom, opened from its home page. Deeper pages bring their own title. */
const PAGES: Record<string, string> = {
  material: "Material",
  concepts: "Concepts",
  students: "Students",
  "saved-students": "Saved students",
  sessions: "Past classes",
  progress: "Progress",
  "sessions/new": "Start teaching",
};

/** The classroom's name and menu on its home page; a way back there everywhere else. */

export function ClassroomHeader({ id, name }: { id: string; name: string }) {
  const base = `/classrooms/${id}`;
  const pathname = usePathname();
  if (pathname === base) return <HomeHeader id={id} name={name} />;
  const title = PAGES[pathname.slice(base.length + 1)];
  return (
    <div className="flex flex-col gap-3">
      <Link href={base} className="-my-2 flex min-h-11 max-w-full items-center gap-1.5 self-start text-body font-medium text-ink-muted hover:text-ink">
        <ArrowLeft size={16} strokeWidth={2} className="shrink-0" aria-hidden /> <span className="truncate">{name}</span>
      </Link>
      {title && (
        <h1 className="text-h1 text-ink">
          <Highlighter>{title}</Highlighter>
        </h1>
      )}
    </div>
  );
}

function HomeHeader({ id, name }: { id: string; name: string }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, start] = useTransition();

  function save() {
    start(async () => {
      const res = await renameClassroomAction(id, draft);
      if (res?.error) setError(res.error);
      else {
        setError(undefined);
        setEditing(false);
      }
    });
  }

  return (
    <div className="flex items-center justify-between gap-4">
      {editing ? (
        <form
          className="flex flex-1 flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="flex gap-2">
            <Input
              aria-label="Classroom name"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              autoFocus
              maxLength={80}
              className="h-11 text-h2"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setDraft(name);
                  setEditing(false);
                }
              }}
            />
            <Button type="submit" variant="primary" size="lg" disabled={pending}>
              Save
            </Button>
          </div>
          <FieldError>{error}</FieldError>
        </form>
      ) : (
        <h1 className="min-w-0 break-words text-h1 text-ink">{name}</h1>
      )}

      {!editing && (
        <Menu
          label="Classroom options"
          align="end"
          className="w-48"
          triggerClassName="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-panel text-ink transition-colors duration-150 hover:bg-panel-hover"
          trigger={<Ellipsis size={20} strokeWidth={2} aria-hidden />}
        >
          {(close) => (
            <>
              <button
                type="button"
                className={menuRow}
                onClick={() => {
                  close();
                  setEditing(true);
                }}
              >
                <Pencil size={16} strokeWidth={1.5} aria-hidden /> Rename
              </button>
              <Link href={`/classrooms/${id}/saved-students`} className={menuRow} onClick={close}>
                <Users size={16} strokeWidth={1.5} aria-hidden /> Saved students
              </Link>
              <button
                type="button"
                className={menuRow}
                onClick={() => {
                  close();
                  setConfirmDelete(true);
                }}
              >
                <Trash2 size={16} strokeWidth={1.5} aria-hidden /> Delete
              </button>
            </>
          )}
        </Menu>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Delete “${name}”?`}
        body={
          <>
            This permanently removes the classroom with all its material, concepts, students, sessions, and
            reports. It can&apos;t be undone.
          </>
        }
        confirmLabel="Delete classroom"
        destructive
        pending={pending}
        onConfirm={() => start(() => deleteClassroomAction(id))}
      />
    </div>
  );
}
