import { LibraryBackdrop } from "@/components/library/library-backdrop";
import { Sidebar } from "@/components/shell/sidebar";
import { listClassrooms } from "@/lib/server/classrooms";

// Every page under the app shell reads the local database; always render fresh.
export const dynamic = "force-dynamic";

export default function AppLayout({ children }: LayoutProps<"/">) {
  const classrooms = listClassrooms().map(({ id, name, color }) => ({ id, name, color }));
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar classrooms={classrooms} />
      <main className="min-w-0 flex-1">
        <LibraryBackdrop />
        {children}
      </main>
    </div>
  );
}
