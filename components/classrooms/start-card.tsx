import Link from "next/link";
import { Loader2, Play } from "lucide-react";
import type { PickView } from "@/components/students/add-students";
import { MaterialMenu, type MaterialItem } from "./material-menu";
import { StudentsMenu, type SeatedStudent } from "./students-menu";

/**
 * The first thing on a classroom: what to teach next and the button to do it,
 * with the class and its files as pictures (docs/DESIGN.md "Start card").
 */
export function StartCard({
  classroomId,
  title,
  action,
  busy,
  lightInk,
  students,
  materials,
  presets,
  saved,
}: {
  classroomId: string;
  title: string;
  /** Null while there's nothing to start yet. */
  action: { label: string; href: string } | null;
  busy: boolean;
  /** The classroom colour is dark, so the card's text is white. */
  lightInk: boolean;
  students: SeatedStudent[];
  materials: MaterialItem[];
  presets: PickView[];
  saved: PickView[];
}) {
  return (
    <section
      aria-label="Teach next"
      className="flex flex-wrap items-end justify-between gap-x-6 rounded-xl bg-accent px-6 pt-6 text-sticky-ink sm:px-9 sm:pt-8"
    >
      <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-5 pb-6 sm:pb-8">
        <h2 className="max-w-[16em] text-balance break-words font-display text-[34px] font-bold leading-[1.05] tracking-[-0.035em] sm:text-[48px]">
          {title}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          {action && (
            <Link
              href={action.href}
              className="inline-flex h-14 items-center gap-2.5 whitespace-nowrap rounded-full px-6 text-[18px] sm:px-7 font-semibold transition-transform duration-150 hover:-translate-y-px"
              style={lightInk ? { background: "#fff", color: "#1b2233" } : { background: "#1b2233", color: "#fff" }}
            >
              <Play size={18} fill="currentColor" aria-hidden /> {action.label}
            </Link>
          )}
          {busy && <Loader2 size={24} className="animate-spin" aria-hidden />}
          <MaterialMenu classroomId={classroomId} materials={materials} />
        </div>
      </div>
      <div className="ml-auto">
        <StudentsMenu classroomId={classroomId} students={students} presets={presets} saved={saved} />
      </div>
    </section>
  );
}
