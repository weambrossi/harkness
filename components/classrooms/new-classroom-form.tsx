"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, ArrowUpRight, Loader2 } from "lucide-react";
import { createClassroomAction } from "@/app/actions/classrooms";
import { Panel } from "@/components/shell/page-container";
import { StickyNote } from "@/components/stationery/sticky-note";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form";
import { colorHex, type ClassroomColor } from "@/lib/palette";
import { cn } from "@/lib/utils";
import { ColorPicker } from "./color-picker";

const MAX_NAME = 80;
/** After this long, tell the teacher we're still working rather than leave a silent spinner. */
const SLOW_MS = 4000;

type Status = "idle" | "submitting" | "success";
type FieldErrors = Partial<Record<"name" | "color", string>>;

/**
 * Creates an empty classroom, then opens it. Material and students are added
 * from the classroom's setup checklist, in either order, whenever suits.
 */
export function NewClassroomForm() {
  const router = useRouter();
  const id = useId();
  const focusName = () => document.getElementById(`${id}-name`)?.focus();

  const [name, setName] = useState("");
  const [color, setColor] = useState<ClassroomColor>("yellow");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [requestError, setRequestError] = useState<string>();
  const [status, setStatus] = useState<Status>("idle");
  const [slow, setSlow] = useState(false);

  const busy = status !== "idle";
  // State updates aren't visible to clicks in the same tick; a ref is.
  const inFlight = useRef(false);

  useEffect(() => {
    if (status !== "submitting") return;
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [status]);

  async function submit() {
    if (inFlight.current) return; // guards double clicks and repeated Enter
    const trimmed = name.trim();
    if (!trimmed) {
      setErrors({ name: "Give the classroom a name." });
      focusName();
      return;
    }
    setErrors({});
    setRequestError(undefined);
    inFlight.current = true;
    setSlow(false);
    setStatus("submitting");

    let res: Awaited<ReturnType<typeof createClassroomAction>>;
    try {
      res = await createClassroomAction({ name: trimmed, color });
    } catch {
      inFlight.current = false;
      setStatus("idle");
      setRequestError("Couldn't create the classroom. Check that Harkness is still running, then try again. Your details are still here.");
      return;
    }

    if ("fieldErrors" in res) {
      inFlight.current = false;
      setStatus("idle");
      setErrors(res.fieldErrors);
      if (res.fieldErrors.name) focusName();
      return;
    }

    setStatus("success");
    router.push(`/classrooms/${res.id}`);
  }

  const nameHintId = `${id}-hint`;
  const nameErrorId = `${id}-error`;
  const near = name.length >= MAX_NAME - 15;

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,600px)_220px]">
      <Panel className="p-5 sm:p-7">
        <form
          noValidate
          aria-busy={status === "submitting"}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="flex flex-col gap-7"
        >
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <Label htmlFor={`${id}-name`}>Classroom name</Label>
              {near && (
                <span className="text-small text-ink-muted" aria-live="polite">
                  {name.length}/{MAX_NAME}
                </span>
              )}
            </div>
            <Input
              id={`${id}-name`}
              name="name"
              autoFocus
              autoComplete="off"
              maxLength={MAX_NAME}
              placeholder="e.g. Period 2 Biology"
              value={name}
              readOnly={busy}
              onChange={(e) => {
                setName(e.target.value);
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
              }}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? `${nameErrorId} ${nameHintId}` : nameHintId}
              className={cn("h-11 text-[17px]", errors.name && "border-danger hover:border-danger focus:border-danger")}
            />
            {errors.name && (
              <p id={nameErrorId} className="flex items-start gap-1.5 text-small text-danger">
                <AlertCircle size={14} className="mt-[3px] shrink-0" aria-hidden />
                <span className="min-w-0 break-words">{errors.name}</span>
              </p>
            )}
            <p id={nameHintId} className="text-small text-ink-muted">
              Shown in the sidebar and on Home. Include the class period or year if you teach the subject more than once.
            </p>
          </div>

          <ColorPicker
            name="color"
            value={color}
            disabled={busy}
            error={errors.color}
            onChange={(c) => {
              setColor(c);
              if (errors.color) setErrors((prev) => ({ ...prev, color: undefined }));
            }}
          />

          {requestError && (
            <div role="alert" className="flex flex-col items-start gap-3 rounded-md border border-danger/40 px-4 py-3 sm:flex-row sm:items-center">
              <p className="flex min-w-0 flex-1 items-start gap-2 text-small text-danger">
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden />
                {requestError}
              </p>
              <Button variant="secondary" size="sm" onClick={() => void submit()}>
                Try again
              </Button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
            <Button type="submit" variant="primary" size="lg" aria-disabled={busy} className={cn(busy && "cursor-progress opacity-80")}>
              {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}
              {status === "success" ? "Opening classroom…" : status === "submitting" ? "Creating…" : "Create classroom"}
            </Button>
            {busy ? (
              <span className="text-body font-medium text-ink-faint" aria-disabled="true">
                Cancel
              </span>
            ) : (
              <Link href="/" className={buttonVariants({ variant: "text", size: "lg" })}>
                <span className="hl hl-swipe">Cancel</span>
              </Link>
            )}
            <p className="basis-full text-small text-ink-muted" aria-live="polite">
              {status === "success"
                ? "Classroom created. Opening it now…"
                : slow && status === "submitting"
                  ? "Still working. This is taking longer than usual; there's no need to click again."
                  : "Next you'll add material and students. Both are optional and can be done in any order."}
            </p>
          </div>
        </form>
      </Panel>

      <figure className="hidden lg:block" aria-hidden>
        <figcaption className="mb-2 text-label text-ink-muted">On Home</figcaption>
        <StickyNote seed="preview" color={colorHex(color)} className="flex aspect-[4/3] flex-col justify-between">
          <span className="chip h-9 w-9 self-end" style={{ "--chip": "var(--panel)" } as React.CSSProperties}>
            <ArrowUpRight size={18} strokeWidth={2} className="text-ink" />
          </span>
          <span className={cn("line-clamp-3 break-words text-h2", name.trim() ? "text-sticky-ink" : "text-sticky-ink/50")}>
            {name.trim() || "Classroom name"}
          </span>
        </StickyNote>
      </figure>
    </div>
  );
}
