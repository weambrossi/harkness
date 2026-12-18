"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  Code2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Plus,
  Presentation,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { MaterialDto } from "@/lib/server/material/dto";
import { Button } from "@/components/ui/button";
import { AddMaterial } from "./add-material";
import { ProgressLog } from "./progress-log";
import { ConfirmDialog } from "@/components/ui/dialog";
import { EmptyState, Panel } from "@/components/shell/page-container";
import { cn } from "@/lib/utils";

const icon = { size: 16, strokeWidth: 1.5 } as const;

function KindIcon({ kind }: { kind: string }) {
  if (kind === "pptx") return <Presentation {...icon} />;
  if (kind === "code") return <Code2 {...icon} />;
  if (kind === "image") return <ImageIcon {...icon} />;
  return <FileText {...icon} />;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function statusText(m: MaterialDto): string {
  if (m.status === "uploaded" || m.status === "extracting")
    return m.kind === "image" ? "Reading your notes…" : "Extracting text…";
  if (m.status === "failed") return m.error ?? "Couldn't read this file.";
  if (m.conceptsStatus === "running") return "Reading it and picking out what matters…";
  if (m.conceptsStatus === "failed") return m.conceptsError ?? "Couldn't pull concepts from this file.";
  if (m.progress) return "Writing the outline…";
  if (m.topicCount) return `${m.subject} · ${m.topicCount} topic${m.topicCount === 1 ? "" : "s"}`;
  return `${m.charCount.toLocaleString()} characters`;
}

const busy = (m: MaterialDto) =>
  m.progress != null ||
  m.status === "uploaded" || m.status === "extracting" || m.conceptsStatus === "running" || (m.status === "extracted" && m.conceptsStatus === "pending");

export function MaterialManager({
  classroomId,
  initial,
  setupVisible,
}: {
  classroomId: string;
  initial: MaterialDto[];
  /** The setup cards are showing above, with their own "Add learning material". */
  setupVisible: boolean;
}) {
  const router = useRouter();
  const [materials, setMaterials] = useState(initial);
  // Pick up material added from the dialog (a refresh sends a new list).
  const [lastInitial, setLastInitial] = useState(initial);
  if (initial !== lastInitial) {
    setLastInitial(initial);
    setMaterials(initial);
  }
  const [adding, setAdding] = useState(false);
  const [toDelete, setToDelete] = useState<MaterialDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const base = `/api/classrooms/${classroomId}/material`;

  const reload = useCallback(async () => {
    const res = await fetch(base, { cache: "no-store" });
    if (res.ok) setMaterials((await res.json()).materials);
  }, [base]);

  // Poll while anything is still being processed.
  const anyBusy = materials.some(busy);
  useEffect(() => {
    if (!anyBusy) return;
    const t = setInterval(reload, 1000);
    return () => clearInterval(t);
  }, [anyBusy, reload]);

  async function retry(id: string) {
    await fetch(`${base}/${id}`, { method: "POST" });
    await reload();
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    await fetch(`${base}/${toDelete.id}`, { method: "DELETE" });
    setDeleting(false);
    setToDelete(null);
    await reload();
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      {materials.length === 0 ? (
        setupVisible ? (
          // The setup card above is the way to add; don't ask twice.
          <p className="py-6 text-center text-body text-ink-muted">Nothing here yet. Files and links you add will show up here.</p>
        ) : (
          <Panel>
            <EmptyState
              title="What are you teaching?"
              action={
                <Button variant="primary" size="lg" onClick={() => setAdding(true)}>
                  <Plus size={18} aria-hidden /> Add learning material
                </Button>
              }
            >
              Add your notes, slides or readings. Your students read them and come to class with questions.
            </EmptyState>
          </Panel>
        )
      ) : (
        <>
          <div className="flex justify-end">
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Plus size={16} aria-hidden /> Add more
            </Button>
          </div>
          <Panel className="divide-y divide-line">
            {materials.map((m) => (
              <div key={m.id}>
                <div className="flex items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-panel-hover">
                  <span className="text-ink-muted">
                    <KindIcon kind={m.kind} />
                  </span>
                  <div className="min-w-0 flex-1">
                    {m.status === "extracted" ? (
                      <Link
                        href={`/classrooms/${classroomId}/material/${m.id}`}
                        className="block truncate font-medium hover:underline"
                      >
                        {m.filename}
                      </Link>
                    ) : (
                      <span className="block truncate font-medium">{m.filename}</span>
                    )}
                    <p
                      className={cn(
                        "flex items-center gap-1.5 text-small",
                        m.status === "failed" || m.conceptsStatus === "failed" ? "text-danger" : "text-ink-muted",
                      )}
                    >
                      {busy(m) && <Loader2 size={12} className="animate-spin" />}
                      {statusText(m)}
                    </p>
                  </div>
                  <span className="text-small text-ink-faint">{formatSize(m.sizeBytes)}</span>
                  {(m.status === "failed" || m.conceptsStatus === "failed") && (
                    <Button variant="text" size="sm" onClick={() => retry(m.id)}>
                      <RotateCcw size={14} strokeWidth={1.5} /> Retry
                    </Button>
                  )}
                  <button
                    type="button"
                    onClick={() => setToDelete(m)}
                    aria-label={`Delete ${m.filename}`}
                    className="rounded-md p-1.5 text-ink-muted hover:bg-panel hover:text-ink"
                  >
                    <Trash2 size={14} strokeWidth={1.5} />
                  </button>
                </div>
                {m.progress && <ProgressLog lines={m.progress} className="mx-4 mb-4 sm:ml-11" />}
              </div>
            ))}
          </Panel>
        </>
      )}

      <AddMaterial classroomId={classroomId} open={adding} onClose={() => setAdding(false)} />

      <ConfirmDialog
        open={toDelete != null}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        pending={deleting}
        destructive
        title={`Remove “${toDelete?.filename}”?`}
        body="Its extracted text is deleted and it stops being used by your students and scoring. Concepts you already have stay in your list."
        confirmLabel="Remove"
      />
    </div>
  );
}
