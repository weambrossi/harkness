import Link from "next/link";
import { BookOpen, History, ListChecks, LogOut } from "lucide-react";
import { NavLink } from "./nav-link";
import { ThemeToggle } from "@/components/theme-toggle";
import { signOutAction } from "@/app/actions/learner";
import { COURSE } from "@/lib/course/syllabus";

const icon = { size: 16, strokeWidth: 1.5 } as const;

/** Left sidebar: one course, so it's just the student's pages. */
export function Sidebar({ name }: { name: string }) {
  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-line bg-panel">
      <div className="px-4 pb-4 pt-5">
        <Link href="/" className="font-serif text-[28px] italic leading-none text-ink">
          Harkness
        </Link>
        <p className="mt-1 text-small text-ink-muted">
          {COURSE.code} · {COURSE.title}
        </p>
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2">
        <NavLink href="/" exact>
          <ListChecks {...icon} /> My 8 items
        </NavLink>
        <NavLink href="/practice">
          <History {...icon} /> Practice exams
        </NavLink>
        <NavLink href="/readings">
          <BookOpen {...icon} /> Readings
        </NavLink>
      </nav>

      <div className="flex flex-col gap-2 border-t border-line p-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="truncate text-small text-ink-muted">{name}</span>
          <form action={signOutAction}>
            <button type="submit" className="flex items-center gap-1 rounded-md px-1.5 py-1 text-small text-ink-muted hover:bg-panel-hover hover:text-ink" title="Sign out on this device">
              <LogOut size={14} strokeWidth={1.5} /> Sign out
            </button>
          </form>
        </div>
        <ThemeToggle />
      </div>
    </aside>
  );
}
