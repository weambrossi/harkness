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
    <div className="flex items-start justify-between gap-6">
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
        <h1 className="text-display text-ink">
          <Highlighter>{name}</Highlighter>
        </h1>
      )}

      {!editing && (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1 pt-2">
          <Link href={`/classrooms/${id}/sessions/new`} className={buttonVariants({ variant: "primary", size: "lg" })}>
            <Play size={16} strokeWidth={2} /> Start teaching
          </Link>
          <Button variant="text" size="sm" onClick={() => setEditing(true)}>
            <Pencil size={14} strokeWidth={1.5} /> Rename
          </Button>
          <Button variant="text" size="sm" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={14} strokeWidth={1.5} /> Delete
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
