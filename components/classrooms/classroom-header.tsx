"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Pencil, Play, Trash2 } from "lucide-react";
import { deleteClassroomAction, renameClassroomAction } from "@/app/actions/classrooms";
import { Highlighter } from "@/components/stationery/highlighter";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { FieldError, Input } from "@/components/ui/form";

export function ClassroomHeader({ id, name }: { id: string; name: string }) {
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
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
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
        <h1 className="min-w-0 break-words text-display text-ink">
          <Highlighter>{name}</Highlighter>
        </h1>
      )}

      {!editing && (
        <div className="flex shrink-0 items-center gap-1 sm:justify-end sm:pt-2">
          <Link
            href={`/classrooms/${id}/sessions/new`}
            className={buttonVariants({ variant: "primary", size: "lg", className: "max-sm:flex-1" })}
          >
            <Play size={16} strokeWidth={2} /> Start teaching
          </Link>
          {/* Icon-only on phones (labels stay for screen readers); 44px targets. */}
          <Button
            variant="text"
            size="sm"
            onClick={() => setEditing(true)}
            title="Rename"
            className="max-sm:h-11 max-sm:w-11 max-sm:px-0"
          >
            <Pencil size={14} strokeWidth={1.5} /> <span className="max-sm:sr-only">Rename</span>
          </Button>
          <Button
            variant="text"
            size="sm"
            onClick={() => setConfirmDelete(true)}
            title="Delete"
            className="max-sm:h-11 max-sm:w-11 max-sm:px-0"
          >
            <Trash2 size={14} strokeWidth={1.5} /> <span className="max-sm:sr-only">Delete</span>
          </Button>
        </div>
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
