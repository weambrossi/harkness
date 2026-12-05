import type { ReactNode } from "react";
import { Highlighter } from "./highlighter";
import { cn } from "@/lib/utils";

/**
 * Page H1 with a highlighter stroke in the current accent.
 * `serif` is for the places DESIGN.md allows Instrument Serif (classroom titles,
 * empty-state headlines); everything else is Inter H1.
 */
export function PageTitle({
  children,
  serif = false,
  className,
}: {
  children: ReactNode;
  serif?: boolean;
  className?: string;
}) {
  return (
    <h1 className={cn(serif ? "text-display" : "text-h1", "text-ink", className)}>
      <Highlighter>{children}</Highlighter>
    </h1>
  );
}
