import Link from "next/link";
import { BookOpen, CirclePlay, Plus } from "lucide-react";
import { RefreshWhile } from "@/components/classrooms/refresh-while";
import { ConceptList, ConceptRow, StatusPill } from "@/components/home/concept-list";
import { UpNextCard } from "@/components/home/up-next-card";
import { EmptyState, PageContainer } from "@/components/shell/page-container";
import { Highlighter } from "@/components/stationery/highlighter";
import { buttonVariants } from "@/components/ui/button";
import { colorHex } from "@/lib/palette";
import { ensureConceptsQueued } from "@/lib/server/concepts/pipeline";
import { homeView } from "@/lib/server/home";
import { endAbandonedSessions } from "@/lib/server/session/live";

const icon = { size: 22, strokeWidth: 1.75 } as const;

/** Home: one thing to teach next, then a few alternatives. Past results live under Activity. */
export default function HomePage() {
  endAbandonedSessions();
  const { upNext, review, others, students } = homeView();
  const reading = upNext?.kind === "setup" && upNext.need === "reading";
  if (reading) ensureConceptsQueued(upNext.classroom.id); // picks up again after a restart

  return (
    <PageContainer>
      <header className="mb-8">
        <h1 className="text-display text-ink">
          Ready to <Highlighter>teach?</Highlighter>
        </h1>
        {upNext && <p className="mt-3 text-body text-ink-muted">Pick up where you left off.</p>}
      </header>

      {!upNext ? (
        <EmptyState
          title="Nothing to teach yet"
          action={
            <Link href="/classrooms/new" className={buttonVariants({ variant: "primary", size: "lg" })}>
              <Plus size={16} strokeWidth={1.5} aria-hidden /> New classroom
            </Link>
          }
        >
          Make a classroom for a subject, add your material, then teach it to a table of AI students.
        </EmptyState>
      ) : (
        <>
          <RefreshWhile active={reading} />
          <UpNextCard upNext={upNext} students={students} />

          {(upNext.kind === "teach" || review.length > 0 || others.length > 0) && (
            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              <ConceptList id="review" title="Review a weak concept" empty="Nothing needs a review right now.">
                {review.map(({ classroom, concept, status }) => (
                  <ConceptRow
                    key={concept.id}
                    classroomId={classroom.id}
                    concept={concept}
                    icon={<BookOpen {...icon} />}
                    detail={classroom.name}
                    chip={<StatusPill color={colorHex(classroom.color)}>{status}</StatusPill>}
                  />
                ))}
              </ConceptList>
              <ConceptList id="others" title="Teach something else" empty="No other concepts are waiting to be taught.">
                {others.map(({ classroom, concept, isNext }) => (
                  <ConceptRow
                    key={concept.id}
                    classroomId={classroom.id}
                    concept={concept}
                    icon={<CirclePlay {...icon} />}
                    detail={`${classroom.name} · ${isNext ? "Next concept" : "Coming up"}`}
                  />
                ))}
              </ConceptList>
            </div>
          )}

          {upNext.classroom.concepts.length > 0 && (
            <Link
              href={`/classrooms/${upNext.classroom.id}#road`}
              className="mt-4 inline-flex min-h-11 items-center text-body text-ink-muted underline underline-offset-4 hover:text-ink"
            >
              Browse all {upNext.classroom.name} concepts
            </Link>
          )}
        </>
      )}
    </PageContainer>
  );
}
