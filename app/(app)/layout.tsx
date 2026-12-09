import { Sidebar } from "@/components/shell/sidebar";
import { requireLearner } from "@/lib/server/learner";

// Every page reads the database; always render fresh.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const learner = await requireLearner();
  return (
    <div className="flex min-h-screen">
      <Sidebar name={learner.name} />
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
