import type { ComponentPropsWithoutRef, ElementType } from "react";
import { seededTilt } from "@/lib/seededTilt";
import { cn } from "@/lib/utils";

type StickyNoteProps<T extends ElementType> = {
  /** Seeds the hover tilt so the same card always leans the same way. */
  seed: string;
  /** Card colour: a classroom palette hex (shown as a soft tint). */
  color: string;
  as?: T;
} & Omit<ComponentPropsWithoutRef<T>, "as" | "color">;

/** Soft colour card for choices (docs/DESIGN.md "Colour cards"). */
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
      className={cn("sticky-note block p-5", className)}
      style={{ "--card": color, "--tilt": `${seededTilt(seed)}deg`, ...style }}
      {...rest}
    />
  );
}
