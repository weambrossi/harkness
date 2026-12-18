import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Panel } from "@/components/shell/page-container";

/** A titled panel of concepts, each row starting a guided session on it. */
export function ConceptList({ id, title, empty, children }: { id: string; title: string; empty: string; children: ReactNode[] }) {
  return (
    <section aria-labelledby={id} className="min-w-0">
      <Panel className="h-full px-3 pb-3 pt-5">
        <h2 id={id} className="px-3 text-h2">
          {title}
        </h2>
        {children.length ? (
          <ul className="mt-2 divide-y divide-line">{children}</ul>
        ) : (
          <p className="px-3 pb-3 pt-2 text-body text-ink-muted">{empty}</p>
        )}
      </Panel>
    </section>
  );
}

export function ConceptRow({
  classroomId,
  concept,
  icon,
  detail,
  chip,
}: {
  classroomId: string;
  concept: { id: string; title: string };
  icon: ReactNode;
  detail: string;
  chip?: ReactNode;
}) {
  return (
    <li className="py-1">
      <Link
        href={`/classrooms/${classroomId}/sessions/new?concept=${concept.id}`}
        className="group flex min-h-16 items-center gap-4 rounded-md px-3 py-2 transition-colors duration-150 hover:bg-panel-hover"
      >
        <span className="shrink-0 text-ink" aria-hidden>
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-h3">{concept.title}</span>
          <span className="block break-words text-small text-ink-muted">{detail}</span>
        </span>
        {chip}
        <ChevronRight
          size={20}
          strokeWidth={1.75}
          className="shrink-0 text-ink-muted transition-transform duration-150 group-hover:translate-x-0.5"
          aria-hidden
        />
      </Link>
    </li>
  );
}

/** Says how well a concept is known in words, on a light tint of its classroom's colour. */
export function StatusPill({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span
      className="inline-flex h-7 shrink-0 items-center rounded-full px-3 text-small font-medium text-ink"
      style={{ background: `color-mix(in srgb, ${color} 25%, var(--panel))` }}
    >
      {children}
    </span>
  );
}
