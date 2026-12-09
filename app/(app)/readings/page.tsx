import { PageContainer } from "@/components/shell/page-container";
import { PageTitle } from "@/components/stationery/page-title";
import { classDayLabel, readingsByDay, READINGS } from "@/lib/course/syllabus";
import { corpusAvailable } from "@/lib/server/course/corpus";

/** What the examiner has read: the syllabus, marked by whether the text is loaded. */
export default function ReadingsPage() {
  const loaded = corpusAvailable();
  const missing = READINGS.filter((r) => !r.available).length;
  return (
    <PageContainer>
      <PageTitle className="mb-3">Readings</PageTitle>
      <p className="mb-8 max-w-2xl text-body text-ink-muted">
        The examiner reads from the course texts below: the Sourcebook, the Wootton selections, the founding documents, and public-domain texts. {missing} readings
        aren&apos;t in its library (mostly <em>Great Tradition</em> pages), so for those it relies on general knowledge of the work.
        {!loaded && <strong className="text-danger"> The course texts aren&apos;t loaded on this server yet.</strong>}
      </p>
      <div className="flex flex-col gap-6">
        {readingsByDay().map((d) => (
          <section key={d.date}>
            <h2 className="mb-1 text-label text-ink-muted">{classDayLabel(d.date)}</h2>
            <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
              {d.readings.map((r) => (
                <li key={r.id} className="flex items-baseline gap-3 px-4 py-2.5">
                  <span className="text-body">
                    <span className="font-medium">{r.author}</span>, {r.title}
                  </span>
                  {r.topic && <span className="truncate text-small text-ink-muted">{r.topic}</span>}
                  <span className={`ml-auto shrink-0 text-small ${r.available ? "text-ink-muted" : "text-ink-faint"}`}>
                    {r.source}
                    {r.available ? "" : " · not in library"}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </PageContainer>
  );
}
