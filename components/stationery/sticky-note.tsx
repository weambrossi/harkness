import type { ComponentPropsWithoutRef, ElementType } from "react";
import { seededTilt } from "@/lib/seededTilt";
import { cn } from "@/lib/utils";

type StickyNoteProps<T extends ElementType> = {
  /** Seeds the tilt so the same note always leans the same way. */
  seed: string;
  /** Fill colour: a classroom palette hex. */
  color: string;
  as?: T;
} & Omit<ComponentPropsWithoutRef<T>, "as" | "color">;

/** Cut-paper choice card (docs/DESIGN.md "Cut-paper look"). */
export function StickyNote<T extends ElementType = "div">({
  seed,
  color,
  as,
  className,
  style,
  ...rest
}: StickyNoteProps<T>) {
  const Component = (as ?? "div") as ElementType;
  return (
    <Component
      className={cn("sticky-note block p-4", className)}
      style={{ background: color, "--tilt": `${seededTilt(seed)}deg`, ...style }}
      {...rest}
    />
  );
}
