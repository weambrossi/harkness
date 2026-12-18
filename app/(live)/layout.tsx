import { LibraryCanvas } from "@/components/library/library-canvas";

// The live classroom hides the sidebar for focus (DESIGN "Classroom screen").
export const dynamic = "force-dynamic";

export default function LiveLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate h-screen overflow-hidden">
      <LibraryCanvas quiet />
      {children}
    </div>
  );
}
