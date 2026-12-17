"use client";

import { useId, useState } from "react";
import { Link2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError, Input } from "@/components/ui/form";
import { LinkError, parseLink } from "@/lib/material/link";

/**
 * "Add from a link": checks the link looks right, then hands it to onAdd.
 * onAdd may be async (import now) and may return an error message to show.
 */
export function LinkInput({
  onAdd,
  label = "Add from a link",
}: {
  onAdd: (url: string) => void | string | undefined | Promise<void | string | undefined>;
  label?: string;
}) {
  const id = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit() {
    let href: string;
    try {
      href = parseLink(value).href;
    } catch (e) {
      setError(e instanceof LinkError ? e.message : "That link doesn't look right.");
      return;
    }
    setError(undefined);
    setPending(true);
    const problem = await onAdd(href);
    setPending(false);
    if (problem) setError(problem);
    else setValue("");
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-label text-ink-muted">
        {label}
      </label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Link2 size={16} strokeWidth={1.75} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden />
          <Input
            id={id}
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://… a web page, PDF, or Google Doc or Slides"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(undefined);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (value.trim() && !pending) submit();
              }
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            className="pl-9"
          />
        </div>
        <Button type="button" variant="secondary" onClick={submit} disabled={!value.trim() || pending}>
          {pending ? <Loader2 size={14} className="animate-spin" /> : null}
          {pending ? "Importing…" : "Add link"}
        </Button>
      </div>
      <div id={`${id}-error`} aria-live="polite">
        <FieldError>{error}</FieldError>
      </div>
    </div>
  );
}
