// The live classroom hides the sidebar for focus (DESIGN "Classroom screen").
export const dynamic = "force-dynamic";

export default function LiveLayout({ children }: { children: React.ReactNode }) {
  return <div className="h-screen overflow-hidden">{children}</div>;
}
