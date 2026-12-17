import Link from "next/link";
import { Home, Plus, Settings, Users } from "lucide-react";
import { NavLink } from "./nav-link";
import { MobileNav } from "./mobile-nav";
import { Mascot } from "@/components/brand/mascot";
import { ThemeToggle } from "@/components/theme-toggle";
import { colorHex, type ClassroomColor } from "@/lib/palette";

export type SidebarClassroom = { id: string; name: string; color: ClassroomColor };

const icon = { size: 15, strokeWidth: 2 } as const;

/** A round pop of colour behind a nav icon. */
function Chip({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="chip h-6 w-6" style={{ "--chip": color } as React.CSSProperties}>
      {children}
    </span>
  );
}

/** Mascot + wordmark, linking home. */
export function Wordmark({ size = 40 }: { size?: number }) {
  return (
    <Link href="/" className="flex min-w-0 items-center gap-2.5 text-ink" aria-label="Harkness home">
      <Mascot size={size} />
      <span className="font-display text-[24px] font-bold leading-none tracking-[-0.03em]">Harkness</span>
    </Link>
  );
}

/** The nav list and theme toggle, shared by the desktop sidebar and the phone drawer. */
function NavContents({ classrooms }: { classrooms: SidebarClassroom[] }) {
  return (
    <>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2">
        <NavLink href="/" exact>
          <Chip color="var(--pop-yellow)">
            <Home {...icon} />
          </Chip>
          Home
        </NavLink>

        <div className="px-2 pb-1 pt-5 text-label text-ink-muted">Classrooms</div>
        {classrooms.map((c) => (
          <NavLink key={c.id} href={`/classrooms/${c.id}`}>
            <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center">
              <span className="h-3 w-3 rounded-full" style={{ background: colorHex(c.color) }} />
            </span>
            <span className="truncate">{c.name}</span>
          </NavLink>
        ))}
        <NavLink href="/classrooms/new">
          <Chip color="var(--pop-mint)">
            <Plus {...icon} />
          </Chip>
          New classroom
        </NavLink>

        <div className="mt-5 flex flex-col gap-0.5">
          <NavLink href="/students">
            <Chip color="var(--pop-pink)">
              <Users {...icon} />
            </Chip>
            Saved students
          </NavLink>
          <NavLink href="/settings">
            <Chip color="var(--pop-lavender)">
              <Settings {...icon} />
            </Chip>
            Settings
          </NavLink>
        </div>
      </nav>

      <div className="border-t border-line p-3">
        <ThemeToggle />
      </div>
    </>
  );
}

/**
 * App navigation (docs/DESIGN.md "App shell"): a left sidebar from `md` up,
 * a top bar with a menu drawer on phones.
 */
export function Sidebar({ classrooms }: { classrooms: SidebarClassroom[] }) {
  return (
    <>
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-panel md:flex">
        <div className="px-4 pb-5 pt-5">
          <Wordmark />
        </div>
        <NavContents classrooms={classrooms} />
      </aside>

      <MobileNav wordmark={<Wordmark size={34} />}>
        <NavContents classrooms={classrooms} />
      </MobileNav>
    </>
  );
}
