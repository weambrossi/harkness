import Link from "next/link";
import { Loader2, Play } from "lucide-react";
import type { PickView } from "@/components/students/add-students";
import { buttonVariants } from "@/components/ui/button";
import { MaterialMenu, type MaterialItem } from "./material-menu";
import { StudentsMenu, type SeatedStudent } from "./students-menu";

/**
 * The first thing on a classroom: what to teach next and the button to do it,
 * with the class and its files as pictures (docs/DESIGN.md "Start card").
 * A parchment notice on the library wall, edged in the classroom's colour.
 */
export function StartCard({
  classroomId,
  title,
  action,
  busy,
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
  students: SeatedStudent[];
  materials: MaterialItem[];
  presets: PickView[];
  saved: PickView[];
}) {
  return (
    <section
      aria-label="Teach next"
      className="pixel-frame flex flex-wrap items-end justify-between gap-x-6 border-t-[9px] border-accent bg-paper px-5 pt-5 text-ink sm:px-7 sm:pt-6"
    >
      <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-5 pb-6">
        <h2 className="text-display max-w-[16em] text-balance break-words">{title}</h2>
        <div className="flex flex-wrap items-center gap-4">
          {action && (
            <Link href={action.href} className={buttonVariants({ variant: "primary", size: "xl" })}>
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
