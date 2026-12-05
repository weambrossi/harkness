import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A marker stroke behind the lower ~60% of the text (docs/DESIGN.md "Highlighter stroke").
 * Colour comes from --accent unless `color` is given.
 */
export function Highlighter({
  children,
  color,
  className,
}: {
  children: ReactNode;
  color?: string;
  className?: string;
}) {
  return (
    <span
      className={cn("hl", className)}
      style={color ? ({ "--hl-color": color } as React.CSSProperties) : undefined}
    >
      {children}
    </span>
  );
}
