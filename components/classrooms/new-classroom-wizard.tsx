"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  Globe,
  Loader2,
  NotebookPen,
  Upload,
  X,
} from "lucide-react";
import { setupClassroomAction } from "@/app/actions/classrooms";
import { Avatar } from "@/components/avatars/avatar";
import { LinkInput } from "@/components/material/link-input";
import { Panel } from "@/components/shell/page-container";
import { StickyNote } from "@/components/stationery/sticky-note";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Textarea } from "@/components/ui/form";
import { ACCEPT_ATTRIBUTE, kindFor, MAX_UPLOAD_BYTES, SUPPORTED_SUMMARY } from "@/lib/material/fileKinds";
import { colorHex, type ClassroomColor } from "@/lib/palette";
import { PERSONA_LABELS, levelLabel, type AvatarSpec, type Persona } from "@/lib/students/types";
import { cn } from "@/lib/utils";
import { ColorPicker } from "./color-picker";

export type PickableStudent = {
  id: string;
  source: "preset" | "saved";
  name: string;
  avatar: AvatarSpec;
  persona: Persona;
  personaNotes: string;
  knowledgeLevel: number;
};

const STEPS = ["Subject", "Material", "Students"] as const;
const MAX_STUDENTS = 8;

type Task = { label: string; status: "pending" | "running" | "done" | "failed"; error?: string };

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function NewClassroomWizard({
  students,
  defaultPicks,
}: {
  students: PickableStudent[];
  defaultPicks: string[];
}) {
  const router = useRouter();
  const nameId = useId();
  const notesId = useId();
  const fileRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string>();
  const [color, setColor] = useState<ClassroomColor>("yellow");
  const [colorError, setColorError] = useState<string>();
  const [files, setFiles] = useState<File[]>([]);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [links, setLinks] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [picked, setPicked] = useState<string[]>(() => defaultPicks.filter((id) => students.some((s) => s.id === id)));
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [createdId, setCreatedId] = useState<string>();

  const busy = tasks !== null && !createdId;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const creating = tasks !== null;
  const shown = useRef({ step, creating });

  // Move focus to the new step's heading so keyboard and screen-reader users
  // land on it. Only on a real change: the subject field has autofocus at first.
  useEffect(() => {
    if (shown.current.step === step && shown.current.creating === creating) return;
    shown.current = { step, creating };
    headingRef.current?.focus();
  }, [step, creating]);

  // Warn before closing or reloading the tab with unsaved setup, or mid-upload.
  const dirty = (name.trim() !== "" || files.length > 0 || links.length > 0 || notes.trim() !== "") && !createdId;
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
  const materialCount = files.length + links.length + (notes.trim() ? 1 : 0);
  const presets = students.filter((s) => s.source === "preset");
  const saved = students.filter((s) => s.source === "saved");

  function next() {
    if (step === 0) {
      const trimmed = name.trim();
      if (!trimmed) return setNameError("Give the classroom a subject.");
      if (trimmed.length > 80) return setNameError("Keep the subject under 80 characters.");
      setNameError(undefined);
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  function addFiles(list: FileList | File[]) {
    const errors: string[] = [];
    const accepted: File[] = [];
    for (const f of Array.from(list)) {
      if (!kindFor(f.name)) errors.push(`${f.name}: Harkness can't read this file type.`);
      else if (f.size > MAX_UPLOAD_BYTES) errors.push(`${f.name}: larger than 25 MB.`);
      else if (f.size === 0) errors.push(`${f.name}: this file is empty.`);
      else accepted.push(f);
    }
    setFiles((prev) => [...prev, ...accepted.filter((f) => !prev.some((p) => p.name === f.name && p.size === f.size))]);
    setFileErrors(errors);
  }

  function toggle(id: string) {
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= MAX_STUDENTS ? prev : [...prev, id]));
  }

  async function create() {
    const plan: Task[] = [
      { label: "Creating the classroom and seating students", status: "running" },
      ...(files.length ? [{ label: `Uploading ${files.length} file${files.length === 1 ? "" : "s"}`, status: "pending" as const }] : []),
      ...links.map((l) => ({ label: `Importing ${new URL(l).hostname}`, status: "pending" as const })),
      ...(notes.trim() ? [{ label: "Saving your notes", status: "pending" as const }] : []),
    ];
    setTasks(plan);
    const update = (i: number, patch: Partial<Task>) => setTasks((prev) => prev && prev.map((t, j) => (j === i ? { ...t, ...patch } : t)));

    const res = await setupClassroomAction({
      name,
      color,
      students: picked.map((id) => ({ id, source: students.find((s) => s.id === id)!.source })),
    }).catch((): { fieldErrors: Record<string, string> } => ({ fieldErrors: { name: "Couldn't create the classroom. Try again." } }));

    if ("fieldErrors" in res) {
      setTasks(null);
      if (res.fieldErrors.color) {
        setColorError(res.fieldErrors.color);
      }
      if (res.fieldErrors.name) setNameError(res.fieldErrors.name);
      setStep(0);
      return;
    }
    update(0, { status: "done" });
    const base = `/api/classrooms/${res.id}/material`;
    let i = 1;
    let failed = false;

    if (files.length) {
      update(i, { status: "running" });
      const form = new FormData();
      files.forEach((f) => form.append("file", f));
      const r = await fetch(base, { method: "POST", body: form }).catch(() => null);
      const body = (await r?.json().catch(() => null)) as { rejected?: { filename: string; error: string }[] } | null;
      const rejected = body?.rejected ?? [];
      if (!r || (!r.ok && !rejected.length)) {
        failed = true;
        update(i, { status: "failed", error: "Upload failed. You can add the files again from the Material tab." });
      } else if (rejected.length) {
        failed = true;
        update(i, { status: "failed", error: rejected.map((x) => `${x.filename}: ${x.error}`).join(" ") });
      } else update(i, { status: "done" });
      i++;
    }

    for (const url of links) {
      update(i, { status: "running" });
      const r = await fetch(`${base}/link`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      }).catch(() => null);
      if (r?.ok) update(i, { status: "done" });
      else {
        failed = true;
        const body = (await r?.json().catch(() => null)) as { error?: string } | null;
        update(i, { status: "failed", error: body?.error ?? "Couldn't import that link." });
      }
      i++;
    }

    if (notes.trim()) {
      update(i, { status: "running" });
      const form = new FormData();
      const title = `${name.trim() || "Classroom"} notes`.replace(/[\\/:*?"<>|]+/g, " ");
      form.append("file", new File([notes], `${title}.md`, { type: "text/markdown" }));
      const r = await fetch(base, { method: "POST", body: form }).catch(() => null);
      if (r?.ok) update(i, { status: "done" });
      else {
        failed = true;
        update(i, { status: "failed", error: "Couldn't save your notes. Paste them again from the Material tab." });
      }
    }

    setCreatedId(res.id);
    if (!failed) {
      router.push(`/classrooms/${res.id}/material?welcome=1`);
      router.refresh();
    }
  }

  /* ───────────── Creating / done ───────────── */
  if (tasks) {
    const anyFailed = tasks.some((t) => t.status === "failed");
    return (
      <Panel className="flex flex-col gap-5 p-8">
        <h2 ref={headingRef} tabIndex={-1} className="text-h2 text-ink focus-visible:outline-none">{createdId ? (anyFailed ? "Created, with a few problems" : "All set") : "Setting up your classroom…"}</h2>
        <ul className="flex flex-col gap-3" aria-live="polite">
          {tasks.map((t, i) => (
            <li key={i} className="flex items-start gap-3">
              <span
                className={cn(
                  "chip mt-0.5 h-6 w-6",
                  t.status === "pending" && "bg-panel-hover! text-ink-faint",
                )}
                style={
                  {
                    "--chip": t.status === "done" ? "var(--pop-mint)" : t.status === "failed" ? "var(--pop-pink)" : "var(--pop-yellow)",
                  } as React.CSSProperties
                }
                aria-hidden
              >
                {t.status === "running" ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : t.status === "done" ? (
                  <Check size={14} strokeWidth={2.5} />
                ) : t.status === "failed" ? (
                  <X size={14} strokeWidth={2.5} />
                ) : null}
              </span>
              <div className="min-w-0">
                <p className={cn("text-body", t.status === "pending" ? "text-ink-muted" : "text-ink")}>
                  {t.label}
                  <span className="sr-only"> — {t.status}</span>
                </p>
                {t.error && <p className="break-words text-small text-danger">{t.error}</p>}
              </div>
            </li>
          ))}
        </ul>
        {createdId && anyFailed && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <p className="text-small text-ink-muted">Your classroom is ready. You can add anything that failed from the Material tab.</p>
            <Button
              variant="primary"
              size="lg"
              onClick={() => {
                router.push(`/classrooms/${createdId}/material?welcome=1`);
                router.refresh();
              }}
            >
              Go to classroom <ArrowRight size={16} />
            </Button>
          </div>
        )}
      </Panel>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Stepper */}
      <ol className="flex flex-wrap items-center gap-2" aria-label="Setup steps">
        {STEPS.map((label, i) => {
          const done = i < step;
          const current = i === step;
          return (
            <li key={label} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => i < step && setStep(i)}
                disabled={i > step}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "flex h-9 items-center gap-2 rounded-full border px-3.5 text-body transition-colors duration-150",
                  current && "border-ink bg-ink font-medium text-paper",
                  done && "border-line bg-panel text-ink hover:border-ink-faint",
                  !current && !done && "border-line bg-panel text-ink-faint",
                )}
              >
                <span
                  className={cn(
                    "flex h-5 w-5 items-center justify-center rounded-full text-[12px] font-semibold",
                    current ? "bg-paper text-ink" : done ? "bg-pop-mint text-sticky-ink" : "bg-panel-hover text-ink-faint",
                  )}
                >
                  {done ? <Check size={12} strokeWidth={3} /> : i + 1}
                </span>
                {label}
              </button>
              {i < STEPS.length - 1 && <span aria-hidden className="h-px w-5 bg-line" />}
            </li>
          );
        })}
      </ol>

      <Panel className="p-6 sm:p-8">
        {/* ───────────── Step 1: Subject ───────────── */}
        {step === 0 && (
          <form
            className="grid gap-8 md:grid-cols-[1fr_220px]"
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <div className="flex flex-col gap-6">
              <h2 ref={headingRef} tabIndex={-1} className="text-h2 text-ink focus-visible:outline-none">
                Name your classroom
              </h2>
              <div className="flex flex-col gap-2">
                <label htmlFor={nameId} className="text-label text-ink-muted">
                  Subject
                </label>
                <Input
                  id={nameId}
                  autoFocus
                  maxLength={80}
                  placeholder="e.g. Cell Biology, or Intro to Databases"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameError) setNameError(undefined);
                  }}
                  aria-invalid={Boolean(nameError)}
                  aria-describedby={nameError ? `${nameId}-error` : undefined}
                  className="h-11 text-[17px]"
                />
                <div id={`${nameId}-error`}>
                  <FieldError>{nameError}</FieldError>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <span className="text-label text-ink-muted">Colour</span>
                <ColorPicker name="color" value={color} onChange={(c) => (setColor(c), setColorError(undefined))} />
                <FieldError>{colorError}</FieldError>
                <p className="text-small text-ink-muted">Pick a base colour or the + for any colour you like.</p>
              </div>
            </div>

            <div className="flex w-full max-w-[240px] flex-col gap-2 md:max-w-none">
              <span className="text-label text-ink-muted">Preview</span>
              <StickyNote seed={name || "preview"} color={colorHex(color)} className="flex aspect-[4/3] flex-col justify-end">
                <span className="line-clamp-3 break-words text-h2">{name.trim() || "Your classroom"}</span>
              </StickyNote>
            </div>

            <div className="flex justify-end md:col-span-2">
              <Button type="submit" variant="primary" size="lg">
                Next: add material <ArrowRight size={16} />
              </Button>
            </div>
          </form>
        )}

        {/* ───────────── Step 2: Material ───────────── */}
        {step === 1 && (
          <div className="flex flex-col gap-7">
            <div>
              <h2 ref={headingRef} tabIndex={-1} className="text-h2 text-ink focus-visible:outline-none">
                What are you teaching from?
              </h2>
              <p className="mt-1 text-body text-ink-muted">
                Add slides, readings or notes. Harkness reads them and pulls out the key concepts your students will ask about.
              </p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                addFiles(e.dataTransfer.files);
              }}
              className={cn(
                "flex flex-col items-center gap-3 rounded-lg border-2 border-dashed px-6 py-9 text-center transition-colors duration-150",
                dragOver ? "border-ink bg-panel-hover" : "border-line",
              )}
            >
              <span className="chip h-11 w-11" style={{ "--chip": "var(--pop-blue)" } as React.CSSProperties} aria-hidden>
                <Upload size={20} strokeWidth={2} />
              </span>
              <p className="text-body text-ink">Drag files here</p>
              <Button variant="secondary" onClick={() => fileRef.current?.click()}>
                Choose files
              </Button>
              <p className="max-w-md text-small text-ink-muted">{SUPPORTED_SUMMARY}. Up to 25 MB each.</p>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept={ACCEPT_ATTRIBUTE}
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>

            {fileErrors.length > 0 && (
              <ul className="flex flex-col gap-1" role="alert">
                {fileErrors.map((err, i) => (
                  <li key={i} className="flex items-start gap-2 break-words text-small text-danger">
                    <AlertCircle size={14} className="mt-[3px] shrink-0" /> {err}
                  </li>
                ))}
              </ul>
            )}

            <LinkInput
              onAdd={(url) => {
                if (links.includes(url)) return "You've already added that link.";
                setLinks((prev) => [...prev, url]);
              }}
            />

            {(files.length > 0 || links.length > 0) && (
              <div className="flex flex-col gap-2">
                <span className="text-label text-ink-muted">Added ({files.length + links.length})</span>
                <ul className="divide-y divide-line rounded-md border border-line">
                  {files.map((f, i) => (
                    <li key={`f-${f.name}-${f.size}`} className="flex items-center gap-3 px-3 py-2">
                      <FileText size={16} className="shrink-0 text-ink-muted" aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-body" title={f.name}>
                        {f.name}
                      </span>
                      <span className="shrink-0 text-small text-ink-muted">{formatBytes(f.size)}</span>
                      <Button
                        variant="text"
                        size="icon"
                        aria-label={`Remove ${f.name}`}
                        onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                      >
                        <X size={14} />
                      </Button>
                    </li>
                  ))}
                  {links.map((l) => (
                    <li key={`l-${l}`} className="flex items-center gap-3 px-3 py-2">
                      <Globe size={16} className="shrink-0 text-ink-muted" aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-body" title={l}>
                        {l}
                      </span>
                      <span className="shrink-0 text-small text-ink-muted">Link</span>
                      <Button
                        variant="text"
                        size="icon"
                        aria-label={`Remove ${l}`}
                        onClick={() => setLinks((prev) => prev.filter((x) => x !== l))}
                      >
                        <X size={14} />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <label htmlFor={notesId} className="text-label text-ink-muted">
                Paste notes <span className="normal-case tracking-normal text-ink-faint">(optional)</span>
              </label>
              <Textarea
                id={notesId}
                rows={4}
                placeholder="Paste lecture notes, a study guide, or a list of topics…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
              <Button variant="text" onClick={() => setStep(0)}>
                <ArrowLeft size={16} /> Back
              </Button>
              <div className="flex flex-wrap items-center gap-3">
                {materialCount === 0 && <span className="text-small text-ink-muted">You can add material later too.</span>}
                <Button variant="primary" size="lg" onClick={next}>
                  {materialCount === 0 ? "Skip for now" : "Next: pick students"} <ArrowRight size={16} />
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ───────────── Step 3: Students ───────────── */}
        {step === 2 && (
          <div className="flex flex-col gap-7">
            <div>
              <h2 ref={headingRef} tabIndex={-1} className="text-h2 text-ink focus-visible:outline-none">
                Who&apos;s in your class?
              </h2>
              <p className="mt-1 text-body text-ink-muted">
                Pick the students at your table. Each one asks different kinds of questions. 3–5 works well; you can
                change them anytime.
              </p>
            </div>

            {[
              { title: "Students", list: presets },
              { title: "Your saved students", list: saved },
            ]
              .filter((g) => g.list.length)
              .map((g) => (
                <fieldset key={g.title} className="flex flex-col gap-3">
                  <legend className="mb-3 text-label text-ink-muted">{g.title}</legend>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
                    {g.list.map((s) => {
                      const on = picked.includes(s.id);
                      const full = !on && picked.length >= MAX_STUDENTS;
                      return (
                        <label
                          key={s.id}
                          className={cn(
                            "relative flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 p-4 text-center transition-colors duration-150 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus",
                            on ? "border-ink bg-panel-hover" : "border-line hover:border-ink-faint",
                            full && "cursor-not-allowed opacity-50",
                          )}
                        >
                          <input
                            type="checkbox"
                            className="sr-only"
                            checked={on}
                            disabled={full}
                            onChange={() => toggle(s.id)}
                            aria-describedby={`${s.id}-desc`}
                          />
                          <span
                            className={cn(
                              "absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors",
                              on ? "border-ink bg-ink text-paper" : "border-line bg-panel",
                            )}
                            aria-hidden
                          >
                            {on && <Check size={13} strokeWidth={3} />}
                          </span>
                          <Avatar avatar={s.avatar} name={s.name} size={64} showBadge={false} />
                          <span className="text-h3 text-ink">{s.name}</span>
                          <span id={`${s.id}-desc`} className="flex flex-col gap-1">
                            <span className="text-small text-ink">
                              {PERSONA_LABELS[s.persona]} · {levelLabel(s.knowledgeLevel)}
                            </span>
                            {s.personaNotes && <span className="line-clamp-2 text-small text-ink-muted">{s.personaNotes}</span>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
              <Button variant="text" onClick={() => setStep(1)} disabled={busy}>
                <ArrowLeft size={16} /> Back
              </Button>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-small text-ink-muted" aria-live="polite">
                  {picked.length === 0
                    ? "Pick at least one student."
                    : picked.length >= MAX_STUDENTS
                      ? `${MAX_STUDENTS} is the most for one table.`
                      : `${picked.length} student${picked.length === 1 ? "" : "s"} · ${materialCount} material${materialCount === 1 ? "" : "s"}`}
                </span>
                <Button variant="primary" size="lg" onClick={create} disabled={busy || picked.length === 0}>
                  <NotebookPen size={16} /> Create classroom
                </Button>
              </div>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
