import Link from "next/link";
import { Plus } from "lucide-react";
import { PageTitle } from "@/components/stationery/page-title";
import { StickyNote } from "@/components/stationery/sticky-note";
import { EmptyState, PageContainer } from "@/components/shell/page-container";
import { buttonVariants } from "@/components/ui/button";
import { listClassrooms } from "@/lib/server/classrooms";
import { colorHex } from "@/lib/palette";

export default function HomePage() {
  const classrooms = listClassrooms();

  return (
    <PageContainer>
      <div className="mb-10 flex items-center justify-between">
        <PageTitle>Your classrooms</PageTitle>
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
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-6">
          {classrooms.map((c) => (
            <li key={c.id}>
              <StickyNote
                as={Link}
                href={`/classrooms/${c.id}`}
                seed={c.id}
                color={colorHex(c.color)}
                className="flex aspect-[4/3] flex-col justify-end"
              >
                <span className="text-h2 text-sticky-ink">{c.name}</span>
              </StickyNote>
            </li>
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
