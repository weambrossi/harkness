"use client";

import { useState } from "react";
import { ImagePlus } from "lucide-react";
import { Avatar } from "@/components/avatars/avatar";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FieldError, Input, Label, Select, Textarea } from "@/components/ui/form";
import { VoicePicker } from "./voice-picker";
import {
  BLOB_VARIANTS,
  PERSONAS,
  PERSONA_DESCRIPTIONS,
  PERSONA_LABELS,
  levelLabel,
  type StudentSettings,
} from "@/lib/students/types";
import { cn } from "@/lib/utils";

export const BLANK_STUDENT: StudentSettings = {
  name: "",
  avatar: { style: "blob", variant: "round" },
  persona: "curious",
  personaNotes: "",
  knowledgeLevel: 40,
  voiceId: null,
};

/** Edit a student's name, avatar, persona, level, and voice (SPEC §2 settings table). */
export function StudentEditor({
  open,
  title,
  initial,
  onClose,
  onSave,
  saveLabel = "Save",
  extraAction,
}: {
  open: boolean;
  title: string;
  initial: StudentSettings;
  onClose: () => void;
  onSave: (s: StudentSettings) => Promise<{ error?: string } | void>;
  saveLabel?: string;
  extraAction?: React.ReactNode;
}) {
  const [s, setS] = useState<StudentSettings>(initial);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Reset the form whenever it opens for a different student.
  const [lastInitial, setLastInitial] = useState(initial);
  if (initial !== lastInitial) {
    setLastInitial(initial);
    setS(initial);
    setError(undefined);
  }

  const set = <K extends keyof StudentSettings>(k: K, v: StudentSettings[K]) => setS((prev) => ({ ...prev, [k]: v }));

  async function uploadPhoto(file: File) {
    setUploading(true);
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/avatars", { method: "POST", body: form });
    const body = await res.json();
    setUploading(false);
    if (!res.ok) setError(body.error);
    else set("avatar", { style: "photo", path: body.path });
  }

  async function save() {
    setSaving(true);
    const res = await onSave({ ...s, name: s.name.trim() });
    setSaving(false);
    if (res && res.error) setError(res.error);
    else onClose();
  }

  return (
    <Dialog open={open} onClose={onClose} title={title} className="w-[min(94vw,600px)]">
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex gap-5">
          <div className="flex w-28 shrink-0 flex-col items-center gap-2 pt-2">
            <Avatar avatar={s.avatar} name={s.name || "Student"} size={88} />
          </div>
          <div className="flex flex-1 flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="student-name">Name</Label>
              <Input
                id="student-name"
                value={s.name}
                onChange={(e) => set("name", e.target.value)}
                placeholder="What the class calls them"
                maxLength={40}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Avatar</Label>
              <div className="flex flex-wrap items-center gap-1.5">
                {BLOB_VARIANTS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-label={`Blob ${v}`}
                    aria-pressed={s.avatar.style === "blob" && s.avatar.variant === v}
                    onClick={() => set("avatar", { style: "blob", variant: v })}
                    className={cn(
                      "rounded-md border p-0.5 transition-colors duration-150",
                      s.avatar.style === "blob" && s.avatar.variant === v ? "border-ink" : "border-transparent hover:border-line",
                    )}
                  >
                    <Avatar avatar={{ style: "blob", variant: v }} name={v} size={34} />
                  </button>
                ))}
                <label
                  className={cn(
                    "flex h-[42px] cursor-pointer items-center gap-1 rounded-md border px-2 text-small text-ink-muted hover:text-ink",
                    s.avatar.style === "photo" ? "border-ink" : "border-line",
                  )}
                >
                  <ImagePlus size={14} strokeWidth={1.5} />
                  {uploading ? "Uploading…" : "Photo"}
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,.gif"
                    className="sr-only"
                    onChange={(e) => e.target.files?.[0] && uploadPhoto(e.target.files[0])}
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="student-persona">Persona</Label>
            <Select
              id="student-persona"
              value={s.persona}
              onChange={(e) => set("persona", e.target.value as StudentSettings["persona"])}
            >
              {PERSONAS.map((p) => (
                <option key={p} value={p}>
                  {PERSONA_LABELS[p]}
                </option>
              ))}
            </Select>
            <p className="text-small text-ink-muted">{PERSONA_DESCRIPTIONS[s.persona]}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="student-level">
              Knowledge level · {levelLabel(s.knowledgeLevel)}
            </Label>
            <input
              id="student-level"
              type="range"
              min={0}
              max={100}
              step={5}
              value={s.knowledgeLevel}
              onChange={(e) => set("knowledgeLevel", Number(e.target.value))}
              className="mt-2 accent-[var(--ink)]"
            />
            <div className="flex justify-between text-small text-ink-faint">
              <span>Beginner</span>
              <span>Advanced</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="student-notes">Personality notes (optional)</Label>
          <Textarea
            id="student-notes"
            value={s.personaNotes}
            onChange={(e) => set("personaNotes", e.target.value)}
            maxLength={500}
            placeholder="e.g. Always asks for a real-world example"
            className="min-h-16"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Voice</Label>
          <VoicePicker value={s.voiceId} onChange={(v) => set("voiceId", v)} />
        </div>

        <FieldError>{error}</FieldError>
        <div className="flex items-center justify-between gap-2">
          <div>{extraAction}</div>
          <div className="flex gap-2">
            <Button variant="text" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving || !s.name.trim()}>
              {saving ? "Saving…" : saveLabel}
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
