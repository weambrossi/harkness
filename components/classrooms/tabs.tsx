"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { slug: "material", label: "Material", hint: "The notes, slides and readings your class is about." },
  { slug: "concepts", label: "Concepts", hint: "The key ideas Harkness found in your material. These are what you’ll teach." },
  { slug: "students", label: "Students", hint: "Who’s sitting at your table." },
  { slug: "sessions", label: "Sessions", hint: "Every class you’ve taught, with its score." },
  { slug: "progress", label: "Progress", hint: "How well you’ve taught each concept so far." },
] as const;

export function ClassroomTabs({ classroomId }: { classroomId: string }) {
  const pathname = usePathname();
  const isActive = (slug: string) => {
    const href = `/classrooms/${classroomId}/${slug}`;
    return pathname === href || pathname.startsWith(href + "/");
  };
  // Only on the tab itself, not on pages inside it (a report, one document).
  const hint = TABS.find((t) => pathname === `/classrooms/${classroomId}/${t.slug}`)?.hint;
  return (
    <>
      <nav className="mt-6 flex flex-wrap gap-2" aria-label="Classroom sections">
        {TABS.map((t) => {
          const href = `/classrooms/${classroomId}/${t.slug}`;
          const active = isActive(t.slug);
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
      {hint && <p className="mt-4 text-body text-ink-muted">{hint}</p>}
    </>
  );
}
