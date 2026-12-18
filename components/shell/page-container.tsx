import type { ReactNode } from "react";
import { Mascot } from "@/components/brand/mascot";
import { cn } from "@/lib/utils";

/** A page: one parchment sheet laid over the library (max 960px). `data-sheet` tells the library where not to draw. */
export function PageContainer({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-sheet className={cn("sheet px-5 py-8 sm:px-10 sm:py-11", className)}>
      {children}
    </div>
  );
}

/** A lighter card on the sheet, in a timber frame. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("pixel-frame bg-panel", className)}>{children}</div>;
}

/** Empty state: the mascot, a display headline, and an action. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <Mascot size={112} className="mb-2" />
      <p className="text-h1 text-ink">{title}</p>
      {children && <p className="max-w-md text-body text-ink-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
