"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { slug: "material", label: "Material" },
  { slug: "concepts", label: "Concepts" },
  { slug: "students", label: "Students" },
  { slug: "sessions", label: "Sessions" },
  { slug: "progress", label: "Progress" },
] as const;

export function ClassroomTabs({ classroomId }: { classroomId: string }) {
  const pathname = usePathname();
  return (
    <nav className="mt-6 flex gap-1 border-b border-line" aria-label="Classroom sections">
      {TABS.map((t) => {
        const href = `/classrooms/${classroomId}/${t.slug}`;
        const active = pathname === href || pathname.startsWith(href + "/");
        return (
          <Link
            key={t.slug}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 pb-2.5 pt-1 text-body transition-colors duration-150",
              active ? "border-ink font-medium text-ink" : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
