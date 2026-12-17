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
    <nav className="mt-6 flex flex-wrap gap-2" aria-label="Classroom sections">
      {TABS.map((t) => {
        const href = `/classrooms/${classroomId}/${t.slug}`;
        const active = pathname === href || pathname.startsWith(href + "/");
        return (
          <Link
            key={t.slug}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-9 items-center rounded-full border px-4 text-body transition-colors duration-150",
              active
                ? "border-ink bg-ink font-medium text-paper"
                : "border-line bg-panel text-ink-muted hover:border-ink-faint hover:text-ink",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
