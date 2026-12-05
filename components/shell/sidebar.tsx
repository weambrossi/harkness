import Link from "next/link";
import { Home, Plus, Settings, Users } from "lucide-react";
import { NavLink } from "./nav-link";
import { ThemeToggle } from "@/components/theme-toggle";
import { colorHex, type ClassroomColor } from "@/lib/palette";

export type SidebarClassroom = { id: string; name: string; color: ClassroomColor };

const icon = { size: 16, strokeWidth: 1.5 } as const;

/** Notion-style left sidebar (docs/DESIGN.md "App shell"). */
export function Sidebar({ classrooms }: { classrooms: SidebarClassroom[] }) {
  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-line bg-panel">
      <div className="px-4 pb-4 pt-5">
        <Link href="/" className="font-serif text-[28px] italic leading-none text-ink">
          Harkness
        </Link>
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2">
        <NavLink href="/" exact>
          <Home {...icon} /> Home
        </NavLink>

        <div className="px-2 pb-1 pt-5 text-label text-ink-muted">Classrooms</div>
        {classrooms.map((c) => (
          <NavLink key={c.id} href={`/classrooms/${c.id}`}>
            <span
              aria-hidden
              className="h-3.5 w-1.5 shrink-0 rounded-[2px]"
              style={{ background: colorHex(c.color) }}
            />
            <span className="truncate">{c.name}</span>
          </NavLink>
        ))}
        <NavLink href="/classrooms/new">
          <Plus {...icon} /> New classroom
        </NavLink>

        <div className="mt-5 flex flex-col gap-0.5">
          <NavLink href="/students">
            <Users {...icon} /> Saved students
          </NavLink>
          <NavLink href="/settings">
            <Settings {...icon} /> Settings
          </NavLink>
        </div>
      </nav>

      <div className="border-t border-line p-3">
        <ThemeToggle />
      </div>
    </aside>
  );
}
