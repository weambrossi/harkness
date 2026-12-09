// The live exam hides the sidebar for focus.
export const dynamic = "force-dynamic";

export default function LiveLayout({ children }: { children: React.ReactNode }) {
  return <div className="h-screen overflow-hidden">{children}</div>;
}
