"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { PenLine, X } from "lucide-react";
import { Avatar } from "@/components/avatars/avatar";
import type { TableStudent } from "./harkness-table";
import { cn } from "@/lib/utils";

const NO_ELEMENTS: readonly unknown[] = [];
const noop = () => {};

const WhiteboardCanvas = dynamic(() => import("./whiteboard-canvas"), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-small text-ink-muted">Loading whiteboard…</div>,
});

/**
 * Whiteboard tab on the right edge (DESIGN "Whiteboard"): slides over about
 * two-thirds of the screen; the class shrinks to a strip of mini avatars so
 * raised hands stay visible (and clickable). Esc closes it. Teacher-only.
 */
export function WhiteboardPanel({
  open,
  onOpen,
  onClose,
  students,
  onStudentClick,
  canCall,
}: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  students: TableStudent[];
  onStudentClick: (id: string) => void;
  canCall: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement)?.closest?.(".excalidraw input, .excalidraw textarea")) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={onOpen}
          className="fixed right-0 top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-2 rounded-l-md border border-r-0 border-line bg-panel px-2 py-4 text-small text-ink-muted shadow-pop hover:text-ink max-sm:hidden"
          aria-label="Open whiteboard"
        >
          <PenLine size={16} strokeWidth={1.5} />
          <span className="[writing-mode:vertical-rl]">Whiteboard</span>
        </button>
      )}

      {/* Clicking the class (left third) closes the board. */}
      {open && <button type="button" aria-label="Close whiteboard" className="fixed inset-0 top-12 z-30 cursor-default" onClick={onClose} />}

      <section
        aria-hidden={!open}
        className={cn(
          "fixed bottom-0 right-0 top-12 z-40 flex w-[68vw] flex-col border-l max-sm:w-full border-line bg-panel shadow-pop transition-transform duration-180 ease-out",
          open ? "translate-x-0" : "pointer-events-none translate-x-full",
        )}
      >
        <div className="flex items-center gap-3 border-b border-line px-3 py-2">
          <span className="text-label text-ink-muted">Whiteboard</span>
          <div className="flex flex-1 items-center justify-center gap-2" aria-label="Class">
            {students.map((s) => {
              const raised = s.state === "raised";
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={!raised || !canCall}
                  onClick={() => onStudentClick(s.id)}
                  title={raised ? `Call on ${s.name}` : s.name}
                  aria-label={raised ? `Call on ${s.name}` : s.name}
                  className={cn("rounded-md p-0.5", raised && canCall && "hover:bg-panel-hover")}
                >
                  <Avatar avatar={s.avatar} state={s.state} name={s.name} size={30} />
                </button>
              );
            })}
          </div>
          <button type="button" onClick={onClose} aria-label="Close whiteboard" className="flex h-11 w-11 items-center justify-center rounded-md text-ink-muted hover:bg-panel-hover hover:text-ink sm:h-auto sm:w-auto sm:p-1">
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>
        <div className="min-h-0 flex-1">
          {/* Stays mounted while closed, so the drawing survives for the whole session. */}
          <WhiteboardCanvas initialElements={NO_ELEMENTS} onChange={noop} />
        </div>
      </section>
    </>
  );
}
