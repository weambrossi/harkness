"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Code2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Presentation,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import type { MaterialDto } from "@/app/api/classrooms/[classroomId]/material/route";
import { Button } from "@/components/ui/button";
import { LinkInput } from "./link-input";
import { ConfirmDialog } from "@/components/ui/dialog";
import { EmptyState, Panel } from "@/components/shell/page-container";
import { ACCEPT_ATTRIBUTE, SUPPORTED_SUMMARY } from "@/lib/material/fileKinds";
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
  if (m.conceptsStatus === "running") return "Finding key concepts…";
  if (m.conceptsStatus === "failed") return m.conceptsError ?? "Couldn't pull concepts from this file.";
  return `${m.charCount.toLocaleString()} characters`;
}

const busy = (m: MaterialDto) =>
  m.status === "uploaded" || m.status === "extracting" || m.conceptsStatus === "running" || (m.status === "extracted" && m.conceptsStatus === "pending");

export function MaterialManager({ classroomId, initial }: { classroomId: string; initial: MaterialDto[] }) {
  const router = useRouter();
  const [materials, setMaterials] = useState(initial);
  const [uploading, setUploading] = useState(false);
  const [rejected, setRejected] = useState<{ filename: string; error: string }[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [toDelete, setToDelete] = useState<MaterialDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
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

  async function upload(files: FileList | File[]) {
    if (!files.length) return;
    setUploading(true);
    setRejected([]);
    const form = new FormData();
    for (const f of Array.from(files)) form.append("file", f);
    try {
      const res = await fetch(base, { method: "POST", body: form });
      const body = await res.json();
      setRejected(body.rejected ?? (body.error ? [{ filename: "", error: body.error }] : []));
      await reload();
      router.refresh();
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function importLink(url: string): Promise<string | undefined> {
    const res = await fetch(`${base}/link`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url }),
    }).catch(() => null);
    if (!res) return "Couldn't reach Harkness. Check it's still running and try again.";
    if (!res.ok) return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't import that link.";
    await reload();
    router.refresh();
  }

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
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          upload(e.dataTransfer.files);
        }}
        className={cn(
          "flex flex-col items-center gap-3 rounded-lg border border-dashed bg-panel px-6 py-10 text-center transition-colors duration-150",
          dragOver ? "border-focus bg-panel-hover" : "border-line",
        )}
      >
        <Upload size={20} strokeWidth={1.5} className="text-ink-muted" />
        <p className="text-body">
          Drop files here, or{" "}
          <button type="button" className="hl hl-swipe font-medium" onClick={() => inputRef.current?.click()}>
            choose files
          </button>
        </p>
        <p className="text-small text-ink-muted">{SUPPORTED_SUMMARY}. Up to 25 MB each.</p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT_ATTRIBUTE}
          className="sr-only"
          aria-label="Upload material"
          onChange={(e) => e.target.files && upload(e.target.files)}
        />
        {uploading && (
          <p className="flex items-center gap-2 text-small text-ink-muted">
            <Loader2 size={14} className="animate-spin" /> Uploading…
          </p>
        )}
      </div>

      <LinkInput onAdd={importLink} label="Or add from a link" />

      {rejected.length > 0 && (
        <ul className="flex flex-col gap-1" role="alert">
          {rejected.map((r, i) => (
            <li key={i} className="flex items-start gap-2 text-small text-danger">
              <AlertCircle size={14} strokeWidth={1.5} className="mt-[3px] shrink-0" />
              <span>
                {r.filename && <strong className="font-medium">{r.filename}: </strong>}
                {r.error}
              </span>
            </li>
          ))}
        </ul>
      )}

      {materials.length === 0 ? (
        <Panel>
          <EmptyState title="No material yet">
            Add the notes, slides, readings, or code you want to learn. Harkness reads them and pulls out the
            key concepts to teach.
          </EmptyState>
        </Panel>
      ) : (
        <Panel className="divide-y divide-line">
          {materials.map((m) => (
            <div key={m.id} className="flex items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-panel-hover">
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
          ))}
        </Panel>
      )}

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
