import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ItemsEditor } from "@/components/items/items-editor";
import { PageContainer } from "@/components/shell/page-container";
import { PageTitle } from "@/components/stationery/page-title";
import { buttonVariants } from "@/components/ui/button";
import { EXAM, ITEM_COUNT } from "@/lib/course/syllabus";
import { requireLearner } from "@/lib/server/learner";

export default async function HomePage() {
  const learner = await requireLearner();
  return (
    <PageContainer className="max-w-none">
      <div className="mb-3 flex items-start justify-between gap-6">
        <PageTitle>My {ITEM_COUNT} items</PageTitle>
        {learner.items.length > 0 && (
          <Link href="/practice" className={buttonVariants({ variant: "primary" })}>
            Practise <ArrowRight size={16} strokeWidth={1.5} />
          </Link>
        )}
      </div>
      <p className="mb-8 max-w-2xl text-body text-ink-muted">
        For the oral final, prepare {ITEM_COUNT} items from the semester. Pick them here, then practise talking them through. For each one, expect questions like:{" "}
        <em>{EXAM.itemQuestions[0]}</em> and <em>{EXAM.itemQuestions[3]}</em>
      </p>
      <ItemsEditor initial={learner.items} />
    </PageContainer>
  );
}
