import Link from "next/link";
import { Play } from "lucide-react";
import { Mascot } from "@/components/brand/mascot";
import { buttonVariants } from "@/components/ui/button";

/** Shown once, right after the setup flow, so the next step is obvious. */
export function WelcomeBanner({
  classroomId,
  studentCount,
  materialCount,
}: {
  classroomId: string;
  studentCount: number;
  materialCount: number;
}) {
  return (
    <section
      aria-label="Classroom ready"
      className="flex flex-col gap-4 rounded-lg p-5 sm:flex-row sm:items-center"
      style={{ background: "color-mix(in srgb, var(--accent) var(--tint), var(--panel))", color: "var(--sticky-ink)" }}
    >
      <Mascot size={56} />
      <div className="min-w-0 flex-1">
        <h2 className="text-h2">Your classroom is ready</h2>
        <p className="text-body">
          {studentCount} student{studentCount === 1 ? " is" : "s are"} seated.{" "}
          {materialCount > 0
            ? "Harkness is reading your material in the background; you can start teaching now."
            : "Add some material below, or start teaching right away in open mode."}
        </p>
      </div>
      <Link
        href={`/classrooms/${classroomId}/sessions/new`}
        className={buttonVariants({ size: "lg", className: "self-start border-0 sm:self-auto" })}
        // Inverse of the card: ink-coloured pill with the card's colour as text.
        style={{ background: "var(--sticky-ink)", color: "color-mix(in srgb, var(--accent) var(--tint), var(--panel))" }}
      >
        <Play size={16} strokeWidth={2} /> Start teaching
      </Link>
    </section>
  );
}
