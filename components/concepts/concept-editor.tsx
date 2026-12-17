"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, GripVertical, Loader2, Plus, RotateCcw, Trash2, X } from "lucide-react";
import {
  addConceptAction,
  addSubtopicAction,
  deleteConceptAction,
  deleteSubtopicAction,
  markConceptsSeenAction,
  moveConceptAction,
  renameSubtopicAction,
  rerunConceptsAction,
  updateConceptAction,
} from "@/app/actions/concepts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { EmptyState, Panel } from "@/components/shell/page-container";
import { cn } from "@/lib/utils";

export type ConceptView = {
  id: string;
  title: string;
  summary: string;
  isNew: boolean;
  subtopics: { id: string; title: string }[];
  sources: { href: string; label: string }[];
};

const icon = { size: 14, strokeWidth: 1.5 } as const;

/** Click-to-edit text. Enter saves, Esc cancels. */
function InlineEdit({
  value,
  onSave,
  className,
  label,
}: {
  value: string;
  onSave: (v: string) => void;
  className?: string;
  label: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
        className={cn("rounded-sm text-left hover:bg-panel-hover", className)}
        title="Click to rename"
      >
        {value}
      </button>
    );
  }
  const commit = () => {
    setEditing(false);
    if (draft.trim() && draft.trim() !== value) onSave(draft.trim());
  };
  return (
    <Input
      aria-label={label}
      autoFocus
      value={draft}
      maxLength={120}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") setEditing(false);
      }}
      className={cn("h-8", className)}
    />
  );
}

export function ConceptEditor({
  classroomId,
  concepts,
  hasMaterial,
  working,
  failedMessage,
}: {
  classroomId: string;
  concepts: ConceptView[];
  hasMaterial: boolean;
  working: boolean;
  failedMessage: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [newTitle, setNewTitle] = useState("");
  const [error, setError] = useState<string>();
  const [dragId, setDragId] = useState<string | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [addingSubFor, setAddingSubFor] = useState<string | null>(null);
  const [subDraft, setSubDraft] = useState("");

  // Refresh while concepts are being pulled from material.
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => router.refresh(), 1500);
    return () => clearInterval(t);
  }, [working, router]);

  // "New" labels clear once the Teacher has seen the tab.
  const anyNew = concepts.some((c) => c.isNew);
  useEffect(() => {
    if (!anyNew) return;
    const t = setTimeout(() => markConceptsSeenAction(classroomId), 4000);
    return () => clearTimeout(t);
  }, [anyNew, classroomId]);

  const run = (fn: () => Promise<{ error?: string } | void>) =>
    start(async () => {
      const res = await fn();
      setError(res && "error" in res ? res.error : undefined);
    });

  return (
    <div className="flex flex-col gap-4">
      {working && (
        <p className="flex items-center gap-2 text-small text-ink-muted" role="status">
          <Loader2 size={14} className="animate-spin" /> Reading your material and pulling out key concepts…
        </p>
      )}
      {failedMessage && !working && (
        <div className="flex items-center justify-between gap-4 rounded-md border border-line bg-panel px-4 py-3">
          <p className="text-small text-danger">{failedMessage}</p>
          <Button variant="text" size="sm" onClick={() => run(() => rerunConceptsAction(classroomId))}>
            <RotateCcw {...icon} /> Try again
          </Button>
        </div>
      )}

      {concepts.length === 0 ? (
        <Panel>
          <EmptyState
            title={working ? "Reading your material…" : "No concepts yet"}
            action={
              hasMaterial && !working ? (
                <Button variant="secondary" onClick={() => run(() => rerunConceptsAction(classroomId))}>
                  <RotateCcw {...icon} /> Pull concepts from material
                </Button>
              ) : undefined
            }
          >
            {hasMaterial
              ? "Harkness pulls the key concepts out of your material. You can also add your own below."
              : "Upload material first, or add concepts by hand below."}
          </EmptyState>
        </Panel>
      ) : (
        <Panel>
          <ol>
            {concepts.map((c, index) => (
              <li
                key={c.id}
                draggable
                onDragStart={(e) => {
                  setDragId(c.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOverIndex(index);
                }}
                onDragEnd={() => {
                  setDragId(null);
                  setOverIndex(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragId && dragId !== c.id) run(() => moveConceptAction(classroomId, dragId, index));
                  setDragId(null);
                  setOverIndex(null);
                }}
                className={cn(
                  "group flex gap-3 border-b border-line px-4 py-4 transition-colors duration-150 last:border-b-0 hover:bg-panel-hover/60",
                  dragId === c.id && "opacity-50",
                  overIndex === index && dragId && dragId !== c.id && "bg-panel-hover",
                )}
              >
                <span className="mt-1 cursor-grab text-ink-faint" aria-hidden>
                  <GripVertical {...icon} />
                </span>
                <span className="mt-[3px] w-6 shrink-0 text-small text-ink-muted tabular-nums">{index + 1}.</span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <InlineEdit
                      label="Concept title"
                      value={c.title}
                      className="text-h3"
                      onSave={(title) => run(() => updateConceptAction(classroomId, c.id, { title }))}
                    />
                    {c.isNew && <span className="text-label text-ink-muted">· New</span>}
                  </div>
                  {c.summary && <p className="mt-0.5 text-small text-ink-muted">{c.summary}</p>}

                  <ul className="mt-2 flex flex-col gap-0.5 pl-1">
                    {c.subtopics.map((s) => (
                      <li key={s.id} className="group/sub flex items-center gap-2 text-small">
                        <span className="text-ink-faint">–</span>
                        <InlineEdit
                          label="Subtopic title"
                          value={s.title}
                          onSave={(title) => run(() => renameSubtopicAction(classroomId, s.id, title))}
                        />
                        <button
                          type="button"
                          aria-label={`Remove subtopic ${s.title}`}
                          onClick={() => run(() => deleteSubtopicAction(classroomId, s.id))}
                          className="rounded-sm p-0.5 text-ink-faint opacity-0 hover:text-ink group-hover/sub:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"
                        >
                          <X size={12} strokeWidth={1.5} />
                        </button>
                      </li>
                    ))}
                    {addingSubFor === c.id ? (
                      <li>
                        <form
                          className="flex gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const t = subDraft;
                            setSubDraft("");
                            setAddingSubFor(null);
                            run(() => addSubtopicAction(classroomId, c.id, t));
                          }}
                        >
                          <Input
                            autoFocus
                            aria-label="New subtopic"
                            placeholder="Subtopic"
                            value={subDraft}
                            onChange={(e) => setSubDraft(e.target.value)}
                            onKeyDown={(e) => e.key === "Escape" && setAddingSubFor(null)}
                            className="h-7 max-w-xs text-small"
                          />
                        </form>
                      </li>
                    ) : (
                      <li>
                        <button
                          type="button"
                          onClick={() => setAddingSubFor(c.id)}
                          className="flex items-center gap-1 text-small text-ink-faint hover:text-ink"
                        >
                          <Plus size={12} strokeWidth={1.5} /> Subtopic
                        </button>
                      </li>
                    )}
                  </ul>

                  {c.sources.length > 0 && (
                    <p className="mt-2 flex flex-wrap gap-x-3 text-small text-ink-faint">
                      {c.sources.map((s) => (
                        <Link key={s.href} href={s.href} className="hover:text-ink hover:underline">
                          {s.label}
                        </Link>
                      ))}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-start gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                  <button
                    type="button"
                    aria-label={`Move ${c.title} up`}
                    disabled={index === 0}
                    onClick={() => run(() => moveConceptAction(classroomId, c.id, index - 1))}
                    className="rounded-md p-1.5 text-ink-muted hover:bg-panel hover:text-ink disabled:opacity-30"
                  >
                    <ArrowUp {...icon} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${c.title} down`}
                    disabled={index === concepts.length - 1}
                    onClick={() => run(() => moveConceptAction(classroomId, c.id, index + 1))}
                    className="rounded-md p-1.5 text-ink-muted hover:bg-panel hover:text-ink disabled:opacity-30"
                  >
                    <ArrowDown {...icon} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${c.title}`}
                    onClick={() => run(() => deleteConceptAction(classroomId, c.id))}
                    className="rounded-md p-1.5 text-ink-muted hover:bg-panel hover:text-ink"
                  >
                    <Trash2 {...icon} />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </Panel>
      )}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const t = newTitle;
          setNewTitle("");
          run(() => addConceptAction(classroomId, t));
        }}
      >
        <Input
          aria-label="New concept"
          placeholder="Add a concept"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          maxLength={120}
        />
        <Button type="submit" variant="secondary" disabled={pending || !newTitle.trim()}>
          <Plus {...icon} /> Add
        </Button>
      </form>
      {error && <p className="text-small text-danger">{error}</p>}
    </div>
  );
}
