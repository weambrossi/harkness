"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { FolderOpen, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/form";
import { ACCEPT_ATTRIBUTE } from "@/lib/material/fileKinds";
import { LinkInput } from "./link-input";

const OFFLINE = "Couldn't reach Harkness. Check it's still running and try again.";

/**
 * The one place material is added: files from the computer, or a link. Opened
 * by the setup card and by the Material tab; lands on the Material tab after.
 */
export function AddMaterial({ classroomId, open, onClose }: { classroomId: string; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string>();
  const base = `/api/classrooms/${classroomId}/material`;

  function close() {
    setError(undefined);
    onClose();
  }

  function showMaterial() {
    router.push(`/classrooms/${classroomId}/material`);
    router.refresh();
  }

  async function upload(files: FileList) {
    if (!files.length || uploading) return;
    setUploading(true);
    setError(undefined);
    const form = new FormData();
    for (const f of Array.from(files)) form.append("file", f);
    try {
      const res = await fetch(base, { method: "POST", body: form });
      const body = (await res.json()) as { error?: string; rejected?: { filename: string; error: string }[] };
      const problem = body.error ?? body.rejected?.map((r) => `${r.filename}: ${r.error}`).join(" ");
      // Files that worked are saved even when another one was turned away.
      if (res.ok) showMaterial();
      if (problem) setError(problem);
      else close();
    } catch {
      setError(OFFLINE);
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
    if (!res) return OFFLINE;
    if (!res.ok) return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't import that link.";
    showMaterial();
    close();
  }

  return (
    <Dialog open={open} onClose={close} title="What are you teaching?" className="w-[min(94vw,520px)]">
      <div
        className="flex flex-col gap-5"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          upload(e.dataTransfer.files);
        }}
      >
        <p className="text-body text-ink-muted">
          Add your notes, slides or readings. Your students read them and come to class with questions.
        </p>
        <div className="flex flex-col gap-2">
          <Button variant="primary" size="lg" className="w-full" onClick={() => inputRef.current?.click()} disabled={uploading}>
            {uploading ? <Loader2 size={18} className="animate-spin" /> : <FolderOpen size={18} aria-hidden />}
            {uploading ? "Adding…" : "Choose files from your computer"}
          </Button>
          <p className="text-center text-small text-ink-muted">PDF, Word, PowerPoint, text, code or photos of notes, up to 25 MB</p>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            accept={ACCEPT_ATTRIBUTE}
            aria-label="Choose files"
            onChange={(e) => e.target.files && upload(e.target.files)}
          />
          <div role="alert">
            <FieldError>{error}</FieldError>
          </div>
        </div>
        <LinkInput onAdd={importLink} label="Or paste a link" />
      </div>
    </Dialog>
  );
}
