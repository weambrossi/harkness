"use client";

import { useState } from "react";
import { ListTree, X } from "lucide-react";

/** The Teacher's optional outline, collapsible on the left (GLOSSARY "Outline"). Students don't see it. */
export function OutlinePanel({ text }: { text: string }) {
  const [open, setOpen] = useState(true);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="absolute left-4 top-4 z-20 flex items-center gap-1.5 rounded-md border border-line bg-panel px-2.5 py-1.5 text-small text-ink-muted shadow-pop hover:text-ink"
      >
        <ListTree size={14} strokeWidth={1.5} /> Outline
      </button>
    );
  }
  return (
    <aside className="anim-fade absolute left-4 top-4 z-20 flex max-h-[55%] w-64 flex-col rounded-lg border border-line bg-panel shadow-pop">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <span className="text-label text-ink-muted">Your outline</span>
        <button type="button" onClick={() => setOpen(false)} aria-label="Collapse outline" className="rounded-md p-0.5 text-ink-muted hover:text-ink">
          <X size={14} strokeWidth={1.5} />
        </button>
      </div>
      <div className="overflow-y-auto whitespace-pre-wrap px-3 py-2 text-small">{text}</div>
    </aside>
  );
}
