"use client";

import { useMemo, useState, useTransition } from "react";
import { BookOpen, FileText, Loader2, MessagesSquare, Play } from "lucide-react";
import { startSessionAction } from "@/app/actions/sessions";
import { StickyNote } from "@/components/stationery/sticky-note";
import { Button } from "@/components/ui/button";
import { FieldError, Label, Textarea } from "@/components/ui/form";
import { Panel } from "@/components/shell/page-container";
import { DEFAULT_ENERGY, ENERGY, suggestConceptCount } from "@/lib/session/tuning";
import { CLASS_ENERGIES, type ClassEnergy } from "@/lib/session/types";
import { cn } from "@/lib/utils";

type Mode = "guided" | "open";
const TIMERS = [5, 10, 15] as const;

/** Start a session: mode, timer, concepts (SPEC §3 "Starting a session"). */
export function SessionSetup({
  classroomId,
  color,
  concepts,
  studentCount,
  startAt,
}: {
  classroomId: string;
  color: string;
  concepts: { id: string; title: string; subtopicCount: number }[];
  studentCount: number;
  /** Concept picked on the road: only it starts ticked, and suggestions run from it. */
  startAt?: string;
}) {
  const [mode, setMode] = useState<Mode>("guided");
  const [timer, setTimer] = useState<(typeof TIMERS)[number]>(5);
  const [energy, setEnergy] = useState<ClassEnergy>(DEFAULT_ENERGY);
  const from = Math.max(0, concepts.findIndex((c) => c.id === startAt));
  const [selected, setSelected] = useState<string[]>(() =>
    concepts.slice(from, from + (startAt ? 1 : suggestConceptCount(5, concepts.length))).map((c) => c.id),
  );
  const [outline, setOutline] = useState("");
  const [showOutline, setShowOutline] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const suggestion = useMemo(() => suggestConceptCount(timer, concepts.length), [timer, concepts.length]);
  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : concepts.filter((c) => [...prev, id].includes(c.id)).map((c) => c.id)));

  const canStart = mode === "open" || selected.length > 0;

  function submit() {
    setError(undefined);
    start(async () => {
      const res = await startSessionAction(classroomId, {
        mode,
        timerMinutes: timer,
        energy,
        conceptIds: mode === "guided" ? selected : [],
        outlineText: outline.trim() || undefined,
      });
      if (res?.error) setError(res.error);
    });
  }

  async function loadOutlineFile(file: File) {
    if (file.size > 200_000) return setError("Outline files must be under 200 KB.");
    setOutline(await file.text());
  }

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h2 className="text-label text-ink-muted">Mode</h2>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-6" role="radiogroup" aria-label="Mode">
          {(
            [
              { value: "guided", title: "Guided", Icon: BookOpen, body: "Walk through the concepts you pick, one at a time, like a study guide." },
              { value: "open", title: "Open", Icon: MessagesSquare, body: "No set structure. Talk freely; students react to what you say." },
            ] as const
          ).map((m) => (
            <StickyNote
              key={m.value}
              as="button"
              type="button"
              role="radio"
              aria-checked={mode === m.value}
              seed={`mode-${m.value}-${classroomId}`}
              color={color}
              onClick={() => setMode(m.value)}
              className={cn("flex min-h-32 flex-col gap-2 text-left outline-offset-4", mode === m.value && "outline-2 outline-solid outline-ink")}
            >
              <span className="flex items-center gap-2 text-h2">
                <m.Icon size={18} strokeWidth={1.5} /> {m.title}
              </span>
              <span className="text-body">{m.body}</span>
            </StickyNote>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-label text-ink-muted">Timer</h2>
        <div className="inline-flex w-fit rounded-md border border-line bg-panel p-0.5" role="radiogroup" aria-label="Timer">
          {TIMERS.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={timer === t}
              onClick={() => setTimer(t)}
              className={cn(
                "h-8 rounded-[4px] px-4 text-body transition-colors duration-150",
                timer === t ? "bg-ink text-paper" : "text-ink-muted hover:text-ink",
              )}
            >
              {t} min
            </button>
          ))}
        </div>
        <p className="text-small text-ink-muted">
          When the timer hits zero, no new hands go up, but you can still take the ones already up. You end the session when you&apos;re ready.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-label text-ink-muted">Class energy</h2>
        <div className="inline-flex w-fit rounded-md border border-line bg-panel p-0.5" role="radiogroup" aria-label="Class energy">
          {CLASS_ENERGIES.map((e) => (
            <button
              key={e}
              type="button"
              role="radio"
              aria-checked={energy === e}
              onClick={() => setEnergy(e)}
              className={cn(
                "h-8 rounded-[4px] px-4 text-body transition-colors duration-150",
                energy === e ? "bg-ink text-paper" : "text-ink-muted hover:text-ink",
              )}
            >
              {ENERGY[e].label}
            </button>
          ))}
        </div>
        <p className="text-small text-ink-muted">{ENERGY[energy].blurb}</p>
      </section>

      {mode === "guided" && (
        <section className="flex flex-col gap-3">
          <div className="flex items-end justify-between">
            <h2 className="text-label text-ink-muted">Concepts</h2>
            <p className="text-small text-ink-muted">
              Suggested: {suggestion} for {timer} min ·{" "}
              <button
                type="button"
                className="hl hl-swipe font-medium text-ink"
                onClick={() => setSelected(concepts.slice(from, from + suggestion).map((c) => c.id))}
              >
                Use suggestion
              </button>
            </p>
          </div>
          {concepts.length === 0 ? (
            <Panel className="px-4 py-6 text-small text-ink-muted">
              No concepts yet. Add material or concepts first, or use Open mode.
            </Panel>
          ) : (
            <Panel className="divide-y divide-line">
              {concepts.map((c, i) => (
                <label key={c.id} className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-panel-hover">
                  <input
                    type="checkbox"
                    checked={selected.includes(c.id)}
                    onChange={() => toggle(c.id)}
                    className="h-4 w-4 accent-[var(--ink)]"
                  />
                  <span className="w-6 text-small tabular-nums text-ink-muted">{i + 1}.</span>
                  <span className="flex-1">{c.title}</span>
                  <span className="text-small text-ink-faint">{c.subtopicCount} subtopics</span>
                </label>
              ))}
            </Panel>
          )}
          <p className="text-small text-ink-muted">
            {selected.length} selected{selected.length > suggestion ? " · more than fits comfortably, but that\u2019s your call" : ""}
          </p>
        </section>
      )}

      <section className="flex flex-col gap-2">
        {showOutline ? (
          <>
            <div className="flex items-center justify-between">
              <Label htmlFor="outline">Outline (optional)</Label>
              <label className="flex cursor-pointer items-center gap-1 text-small text-ink-muted hover:text-ink">
                <FileText size={14} strokeWidth={1.5} /> Load a .txt or .md file
                <input type="file" accept=".txt,.md,.markdown" className="sr-only" onChange={(e) => e.target.files?.[0] && loadOutlineFile(e.target.files[0])} />
              </label>
            </div>
            <Textarea
              id="outline"
              value={outline}
              onChange={(e) => setOutline(e.target.value)}
              placeholder={"What you plan to cover, e.g.\n1. What a primary key is\n2. Why it must be unique"}
              className="min-h-28"
              maxLength={20_000}
            />
            <p className="text-small text-ink-muted">Shown beside you while you teach. Students don&apos;t see it.</p>
          </>
        ) : (
          <button type="button" onClick={() => setShowOutline(true)} className="w-fit text-small text-ink-muted hover:text-ink">
            + Add an outline for this session
          </button>
        )}
      </section>

      <FieldError>{error}</FieldError>
      <div className="flex items-center justify-between border-t border-line pt-6">
        <p className="text-small text-ink-muted">
          {studentCount} student{studentCount === 1 ? "" : "s"} at the table
        </p>
        <Button variant="primary" size="lg" onClick={submit} disabled={!canStart || pending}>
          {pending ? (
            <>
              <Loader2 size={16} className="animate-spin" /> Getting the class ready…
            </>
          ) : (
            <>
              <Play size={16} strokeWidth={1.5} /> Start session
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
