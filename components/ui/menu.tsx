"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A button that opens a small panel under (or over) it. Holds links and buttons in
 * normal tab order; closes on Esc, an outside click, or `close()`.
 */
export function Menu({
  label,
  trigger,
  children,
  triggerClassName,
  align = "start",
  side = "bottom",
  className,
}: {
  /** Accessible name and tooltip for the trigger. */
  label: string;
  trigger: ReactNode;
  children: (close: () => void) => ReactNode;
  triggerClassName?: string;
  align?: "start" | "end";
  /** Which side of the trigger the panel opens on. */
  side?: "top" | "bottom";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open && (
        <div
          className={cn(
            "anim-fade absolute z-30 w-[min(300px,calc(100vw-72px))] rounded-lg border border-line bg-panel p-2 text-ink shadow-pop",
            side === "top" ? "bottom-full mb-2" : "top-full mt-2",
            align === "end" ? "right-0" : "left-0",
            className,
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** Shared look for a full-width row in a Menu. */
export const menuRow =
  "flex min-h-11 w-full min-w-0 items-center gap-3 rounded-md px-2 text-left text-body font-medium transition-colors duration-150 hover:bg-panel-hover";

/** Small icon button at the end of a Menu row. */
export const menuIconButton =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-panel-hover hover:text-ink disabled:opacity-50";
