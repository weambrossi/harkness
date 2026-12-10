"use client";

import { useActionState, useState } from "react";
import { startExamAction, type StartState } from "@/app/actions/exams";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/form";
import { EXAM_LENGTHS, type ExamItem } from "@/lib/exam/items";
import { cn } from "@/lib/utils";

/** Choose which items to practise and for how long; the real exam is 45 minutes for all 8. */
export function StartExamForm({ items }: { items: ExamItem[] }) {
  const [state, action, pending] = useActionState<StartState, FormData>(startExamAction, {});
  const [chosen, setChosen] = useState(() => new Set(items.map((i) => i.id)));
  const [minutes, setMinutes] = useState<number>(items.length >= 6 ? 45 : items.length >= 3 ? 30 : 15);
  const [mode, setMode] = useState<"coach" | "exam">("coach");
  const toggle = (id: string) =>
    setChosen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const perItem = chosen.size ? Math.round(minutes / chosen.size) : 0;

  return (
    <form action={action} className="flex flex-col gap-6">
      <div>
        <h2 className="text-h3">Start practising</h2>
        <p className="mt-1 text-small text-ink-muted">
          The real exam is 45 minutes on all your items. Practise them all, or just the ones you&apos;re least sure of.
        </p>
      </div>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-label text-ink-muted">How</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              [
                "coach",
                "Practice with coaching",
                "After each answer you get quick feedback and a pointer into the text, and each question tells you which kind of exam question it is. Best for getting ready.",
              ],
              ["exam", "Mock exam", "A straight run-through like the real thing: no hints along the way, feedback at the end. Best once you feel ready."],
            ] as const
          ).map(([value, label, help]) => (
            <label
              key={value}
              className={cn(
                "flex cursor-pointer flex-col gap-1 rounded-md border p-3",
                mode === value ? "border-ink bg-panel-hover" : "border-line hover:bg-panel-hover",
              )}
            >
              <input type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="sr-only" />
              <span className="text-body font-medium">{label}</span>
              <span className="text-small text-ink-muted">{help}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-label text-ink-muted">Items</legend>
        <div className="flex flex-col gap-1">
          {items.map((item, i) => (
            <label key={item.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-panel-hover">
              <input type="checkbox" name="itemIds" value={item.id} checked={chosen.has(item.id)} onChange={() => toggle(item.id)} className="accent-ink" />
              <span className="w-5 text-small text-ink-muted">{i + 1}.</span>
              <span className="text-body">{item.title}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-label text-ink-muted">Length</legend>
        <div className="flex gap-2">
          {EXAM_LENGTHS.map((m) => (
            <label
              key={m}
              className={cn(
                "cursor-pointer rounded-md border px-3 py-1.5 text-body",
                minutes === m ? "border-ink bg-panel-hover" : "border-line hover:bg-panel-hover",
              )}
            >
              <input type="radio" name="minutes" value={m} checked={minutes === m} onChange={() => setMinutes(m)} className="sr-only" />
              {m} min
            </label>
          ))}
        </div>
        {chosen.size > 0 && <p className="text-small text-ink-muted">About {perItem} min per item.</p>}
      </fieldset>

      <FieldError>{state.error}</FieldError>
      <div className="flex items-center gap-4">
        <Button type="submit" variant="primary" size="lg" disabled={pending || chosen.size === 0}>
          {pending ? "Reading your items…" : mode === "coach" ? "Start practising" : "Begin mock exam"}
        </Button>
        <p className="text-small text-ink-muted">Answer out loud (Chrome or Edge) or by typing.</p>
      </div>
    </form>
  );
}
