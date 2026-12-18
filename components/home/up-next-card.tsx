import Link from "next/link";
import { ArrowRight, BookOpen, CalendarDays, Play } from "lucide-react";
import { ClassPeek } from "@/components/avatars/class-peek";
import { StickyNote } from "@/components/stationery/sticky-note";
import { buttonVariants } from "@/components/ui/button";
import { daysAgo } from "@/lib/daysAgo";
import type { UpNext } from "@/lib/home/plan";
import { colorHex } from "@/lib/palette";
import type { AvatarSpec } from "@/lib/students/types";

type Content = { title: string; detail: string | null; when: string | null; action: { label: string; href: string } };

const SETUP = {
  material: { title: "Add something to teach", label: "Add material", path: "" },
  reading: { title: "Reading your material…", label: "Open classroom", path: "" },
  concepts: { title: "Add concepts to teach", label: "Add concepts", path: "/concepts" },
  students: { title: "Seat some students", label: "Add students", path: "/students" },
} as const;

function contentOf(upNext: UpNext): Content {
  const base = `/classrooms/${upNext.classroom.id}`;
  if (upNext.kind === "setup") {
    const { title, label, path } = SETUP[upNext.need];
    return { title, detail: null, when: null, action: { label, href: base + path } };
  }
  const { position } = upNext;
  const place = position && `Concept ${position.number} of ${position.total}`;
  if (upNext.kind === "live") {
    const { session } = upNext;
    return {
      title: session.concept?.title ?? "Open session",
      detail: place,
      when: "Class is in session",
      action: { label: "Back to class", href: `/live/${session.id}` },
    };
  }
  const { concept, classroom } = upNext;
  return {
    title: concept.title,
    detail: place,
    // A concept that's next has usually never been taught, so fall back to the class itself.
    when: concept.lastTaughtAt
      ? `Last taught ${daysAgo(concept.lastTaughtAt)}`
      : classroom.lastSessionAt && `Last class ${daysAgo(classroom.lastSessionAt)}`,
    action: { label: "Start session", href: `${base}/sessions/new?concept=${concept.id}` },
  };
}

/** The one thing to do next, on the classroom's colour (docs/DESIGN.md "Home"). */
export function UpNextCard({ upNext, students }: { upNext: UpNext; students: { id: string; avatar: AvatarSpec }[] }) {
  const { classroom } = upNext;
  const { title, detail, when, action } = contentOf(upNext);
  const color = colorHex(classroom.color);
  const ActionIcon = upNext.kind === "setup" ? ArrowRight : Play;

  return (
    <StickyNote
      as="section"
      aria-labelledby="up-next"
      color={color}
      // The focus ring sits on the card's colour, so it takes the card's ink.
      style={{ "--focus": "var(--sticky-ink)" } as React.CSSProperties}
      className="sticky-note-still flex flex-col justify-between gap-x-6 p-0 px-6 pt-6 sm:px-9 sm:pt-7 lg:flex-row"
    >
      <div className="min-w-0 pb-6 lg:flex-1 lg:pb-8">
        <p className="inline-flex h-8 items-center bg-[#fffaec] px-4 text-label text-sticky-ink">Up next</p>
        <h2
          id="up-next"
          className="mt-4 text-balance break-words font-display text-[38px] leading-none sm:text-[50px]"
        >
          {title}
        </h2>
        <ul className="mt-4 flex flex-col gap-2 text-[16px]">
          <li className="flex items-start gap-3">
            <BookOpen size={18} strokeWidth={1.75} className="mt-[3px] shrink-0" aria-hidden />
            <span className="min-w-0 break-words">
              {classroom.name}
              {detail && ` · ${detail}`}
            </span>
          </li>
          {when && (
            <li className="flex items-start gap-3">
              <CalendarDays size={18} strokeWidth={1.75} className="mt-[3px] shrink-0" aria-hidden />
              {when}
            </li>
          )}
        </ul>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-x-4 lg:flex-col lg:flex-nowrap lg:gap-y-6 lg:pt-10">
        <Link
          href={action.href}
          className={buttonVariants({ variant: "dark", size: "xl", className: "mb-6 lg:mb-0" })}
        >
          <ActionIcon size={18} strokeWidth={2} aria-hidden /> {action.label}
        </Link>
        {students.length > 0 && (
          <div className="ml-auto">
            <ClassPeek students={students} />
          </div>
        )}
      </div>
    </StickyNote>
  );
}
