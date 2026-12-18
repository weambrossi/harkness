import type { ComponentPropsWithoutRef, ElementType } from "react";
import { needsLightInk } from "@/lib/palette";
import { cn } from "@/lib/utils";

type StickyNoteProps<T extends ElementType> = {
  /** Card colour: a classroom palette hex (shown as a soft tint). */
  color: string;
  as?: T;
} & Omit<ComponentPropsWithoutRef<T>, "as" | "color">;

/** Soft colour card for choices (docs/DESIGN.md "Colour cards"). */
export function StickyNote<T extends ElementType = "div">({
  color,
  as,
  className,
  style,
  ...rest
}: StickyNoteProps<T>) {
  const Component = (as ?? "div") as ElementType;
  // Dark custom colours show at full strength with white text, in both themes.
  const dark = needsLightInk(color);
  return (
    <Component
      className={cn("sticky-note block p-5", className)}
      style={{
        "--card": color,
        ...(dark ? { "--tint": "100%", "--sticky-ink": "#ffffff" } : {}),
        ...style,
      }}
      {...rest}
    />
  );
}
