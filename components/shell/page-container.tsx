import type { ReactNode } from "react";
import { Mascot } from "@/components/brand/mascot";
import { cn } from "@/lib/utils";

/** Centred content column on the graph paper (max ~960px). */
export function PageContainer({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mx-auto w-full max-w-[960px] px-5 py-8 sm:px-8 sm:py-12", className)}>{children}</div>;
}

/** Plain white panel with big soft corners. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border border-line bg-panel", className)}>{children}</div>;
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
