import { notFound } from "next/navigation";
import { Highlighter } from "@/components/stationery/highlighter";
import { PageTitle } from "@/components/stationery/page-title";
import { StickyNote } from "@/components/stationery/sticky-note";
import { PageContainer, Panel } from "@/components/shell/page-container";
import { Button } from "@/components/ui/button";
import { CLASSROOM_COLOR_NAMES, colorHex, colorLabel } from "@/lib/palette";

/** Dev gallery for the stationery components (T0.4). */
export default function StationeryGallery() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <PageContainer className="flex flex-col gap-12">
      <PageTitle>Stationery gallery</PageTitle>

      <section className="flex flex-col gap-4">
        <h2 className="text-label text-ink-muted">Titles</h2>
        <PageTitle serif>Database Fundamentals</PageTitle>
        <div className="flex flex-wrap gap-6">
          {CLASSROOM_COLOR_NAMES.map((c) => (
            <span key={c} className="text-h2">
              <Highlighter color={colorHex(c)}>{colorLabel(c)}</Highlighter>
            </span>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-label text-ink-muted">Buttons</h2>
        <Panel className="flex flex-wrap items-center gap-3 p-6">
          <Button variant="primary">Primary</Button>
          <Button variant="secondary">Secondary (hover me)</Button>
          <Button variant="text">Text button</Button>
          <Button variant="danger">Delete</Button>
          <Button variant="primary" disabled>
            Disabled
          </Button>
        </Panel>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-label text-ink-muted">Sticky notes</h2>
        <div className="grid grid-cols-4 gap-6">
          {CLASSROOM_COLOR_NAMES.map((c) => (
            <StickyNote key={c} seed={`demo-${c}`} color={colorHex(c)} className="aspect-[4/3]" tabIndex={0}>
              <span className="text-h3">{colorLabel(c)}</span>
            </StickyNote>
          ))}
        </div>
      </section>
    </PageContainer>
  );
}
