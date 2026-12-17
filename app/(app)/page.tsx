import Link from "next/link";
import { ArrowUpRight, Plus } from "lucide-react";
import { Highlighter } from "@/components/stationery/highlighter";
import { StickyNote } from "@/components/stationery/sticky-note";
import { EmptyState, PageContainer } from "@/components/shell/page-container";
import { buttonVariants } from "@/components/ui/button";
import { listClassrooms } from "@/lib/server/classrooms";
import { colorHex } from "@/lib/palette";

export default function HomePage() {
  const classrooms = listClassrooms();

  return (
    <PageContainer>
      <div className="mb-8 flex flex-col gap-5 sm:mb-10 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        <div>
          <h1 className="text-display text-ink">
            What are we <Highlighter>teaching</Highlighter> today?
          </h1>
          {classrooms.length > 0 && (
            <p className="mt-3 text-body text-ink-muted">Pick a classroom, or start a new one.</p>
          )}
        </div>
        {classrooms.length > 0 && (
          <Link href="/classrooms/new" className={buttonVariants({ variant: "primary" })}>
            <Plus size={16} strokeWidth={1.5} /> New classroom
          </Link>
        )}
      </div>

      {classrooms.length === 0 ? (
        <EmptyState
          title="Nothing to teach yet"
          action={
            <Link href="/classrooms/new" className={buttonVariants({ variant: "primary", size: "lg" })}>
              <Plus size={16} strokeWidth={1.5} /> New classroom
            </Link>
          }
        >
          Make a classroom for a subject, add your material, then teach it to a table of AI students.
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
          {classrooms.map((c) => (
            <li key={c.id}>
              <StickyNote
                as={Link}
                href={`/classrooms/${c.id}`}
                seed={c.id}
                color={colorHex(c.color)}
                className="group flex aspect-[2/1] flex-col justify-between sm:aspect-[4/3]"
              >
                <span
                  aria-hidden
                  className="chip h-9 w-9 self-end transition-transform duration-200 group-hover:rotate-45"
                  style={{ "--chip": "var(--panel)" } as React.CSSProperties}
                >
                  <ArrowUpRight size={18} strokeWidth={2} className="text-ink" />
                </span>
                <span className="text-h2 text-sticky-ink">{c.name}</span>
              </StickyNote>
            </li>
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
