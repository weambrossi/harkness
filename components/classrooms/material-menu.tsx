"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import type { MaterialKind } from "@/db/schema";
import { AddMaterial } from "@/components/material/add-material";
import { KindChip } from "@/components/material/kind-icon";
import { ConfirmDialog } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/form";
import { Menu, menuIconButton, menuRow } from "@/components/ui/menu";

export type MaterialItem = { id: string; filename: string; kind: MaterialKind };

/** The class's files as a stack of icons on the start card; opens a list to read, remove or add them. */
export function MaterialMenu({ classroomId, materials }: { classroomId: string; materials: MaterialItem[] }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [toDelete, setToDelete] = useState<MaterialItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string>();
  const n = materials.length;

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    const res = await fetch(`/api/classrooms/${classroomId}/material/${toDelete.id}`, { method: "DELETE" }).catch(() => null);
    setDeleting(false);
    if (!res?.ok) return setError("Couldn't remove that file. Try again.");
    setToDelete(null);
    router.refresh();
  }

  return (
    <>
      {n === 0 ? (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex h-14 items-center gap-2 whitespace-nowrap rounded-full bg-white px-6 text-[18px] font-semibold text-[#1b2233] transition-transform duration-150 hover:-translate-y-px"
        >
          <Plus size={18} strokeWidth={2.5} aria-hidden /> Add material
        </button>
      ) : (
        <Menu
          label={`Material: ${n} file${n === 1 ? "" : "s"}`}
          triggerClassName="flex h-14 items-center gap-2 rounded-full bg-white pl-2.5 pr-4 text-[#1b2233] transition-transform duration-150 hover:-translate-y-px"
          trigger={
            <>
              <span className="flex -space-x-1.5">
                {materials.slice(0, 3).map((m) => (
                  <KindChip key={m.id} kind={m.kind} className="ring-2 ring-white" />
                ))}
              </span>
              {n > 3 && <span className="text-small font-semibold">+{n - 3}</span>}
              <ChevronDown size={18} strokeWidth={2} aria-hidden />
            </>
          }
        >
          {(close) => (
            <>
              <ul className="max-h-72 overflow-y-auto">
                {materials.map((m) => (
                  <li key={m.id} className="flex items-center">
                    <Link href={`/classrooms/${classroomId}/material/${m.id}`} title={m.filename} className={menuRow}>
                      <KindChip kind={m.kind} className="h-8 w-8" />
                      <span className="truncate">{m.filename}</span>
                    </Link>
                    <button
                      type="button"
                      aria-label={`Remove ${m.filename}`}
                      className={menuIconButton}
                      onClick={() => {
                        close();
                        setError(undefined);
                        setToDelete(m);
                      }}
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
                  setAdding(true);
                }}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line">
                  <Plus size={16} strokeWidth={2} aria-hidden />
                </span>
                Add material
              </button>
            </>
          )}
        </Menu>
      )}

      <AddMaterial classroomId={classroomId} open={adding} onClose={() => setAdding(false)} />
      <ConfirmDialog
        open={toDelete != null}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        pending={deleting}
        destructive
        title={`Remove “${toDelete?.filename}”?`}
        body={
          <>
            Your students stop using it. Concepts you already have stay on your road.
            <FieldError>{error}</FieldError>
          </>
        }
        confirmLabel="Remove"
      />
    </>
  );
}
