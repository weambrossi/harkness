import { redirect } from "next/navigation";
import { JoinForm } from "./join-form";
import { COURSE } from "@/lib/course/syllabus";
import { classPasscode } from "@/lib/server/env";
import { currentLearner } from "@/lib/server/learner";

export const dynamic = "force-dynamic";

export default async function JoinPage() {
  if (await currentLearner()) redirect("/");
  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <p className="font-serif text-[44px] italic leading-none text-ink">Harkness</p>
        <p className="mt-2 text-body text-ink-muted">
          Practise the {COURSE.code} oral final: bring your 8 items and talk them through with an examiner who has read the course.
        </p>
        <div className="mt-8">
          <JoinForm needsPasscode={classPasscode() != null} />
        </div>
      </div>
    </div>
  );
}
