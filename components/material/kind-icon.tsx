import { Code2, FileText, Image as ImageIcon, NotebookText, Presentation, type LucideIcon } from "lucide-react";
import type { MaterialKind } from "@/db/schema";
import { cn } from "@/lib/utils";

const KIND: Record<MaterialKind, { Icon: LucideIcon; color: string }> = {
  pdf: { Icon: FileText, color: "#FF9F8A" },
  docx: { Icon: FileText, color: "var(--pop-blue)" },
  pptx: { Icon: Presentation, color: "var(--pop-orange)" },
  text: { Icon: NotebookText, color: "var(--pop-mint)" },
  code: { Icon: Code2, color: "var(--pop-lavender)" },
  image: { Icon: ImageIcon, color: "var(--pop-pink)" },
};

/** A round colour chip showing what kind of file something is. */
export function KindChip({ kind, className }: { kind: MaterialKind; className?: string }) {
  const { Icon, color } = KIND[kind];
  return (
    <span
      aria-hidden
      className={cn("chip h-9 w-9", className)}
      style={{ "--chip": color, "--sticky-ink": "#1b2233" } as React.CSSProperties}
    >
      <Icon size={17} strokeWidth={2} />
    </span>
  );
}
