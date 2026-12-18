import { cookies } from "next/headers";
import Link from "next/link";
import { Pencil } from "lucide-react";
import { METRIC_LABELS, type Metric } from "@/lib/scoring/metrics";
import { nextConceptIndex } from "@/lib/classrooms/road";
import { isReadingMaterial, setupHiddenCookie } from "@/lib/classrooms/setup";
import { briefStatuses, ensureBriefs } from "@/lib/server/briefs";
import { ensureConceptsQueued } from "@/lib/server/concepts/pipeline";
import { listConcepts } from "@/lib/server/concepts/queries";
import { listMaterials } from "@/lib/server/material/service";
import { classroomProgress } from "@/lib/server/progress";
import { background, isQueued } from "@/lib/server/queue";
import { sessionHistory } from "@/lib/server/session/history";
import { endAbandonedSessions } from "@/lib/server/session/live";
import { listPresets, listSavedStudents, listStudents, toPickView } from "@/lib/server/students";
import { ConceptRoad } from "@/components/classrooms/concept-road";
import { LibraryCanvas } from "@/components/library/library-canvas";
import { RefreshWhile } from "@/components/classrooms/refresh-while";
import { StartCard } from "@/components/classrooms/start-card";
import { Panel } from "@/components/shell/page-container";

const METRICS: Metric[] = ["accuracy", "coverage", "resolving", "clarity"];
const SHOWN = 3;

const day = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** A classroom's home: what to teach next, the concept road, and how past classes went. */
export default async function ClassroomHome({ params }: PageProps<"/classrooms/[classroomId]">) {
  const { classroomId } = await params;
  const base = `/classrooms/${classroomId}`;

  ensureConceptsQueued(classroomId);
  endAbandonedSessions({ classroomId });
  // Write student briefs ahead of class, so starting one is quick.
  if (
    briefStatuses(classroomId).some((s) => s.status === "missing" || s.status === "stale") &&
    !isQueued(`briefs:${classroomId}`)
  ) {
    background("briefs", () => ensureBriefs(classroomId));
  }

  const materials = listMaterials(classroomId);
  const students = listStudents(classroomId);
  const progress = classroomProgress(classroomId);
  const summaries = new Map(listConcepts(classroomId).map((c) => [c.id, c.summary]));
  const concepts = progress.concepts.map((c) => ({
    id: c.id,
    title: c.title,
    summary: summaries.get(c.id) ?? "",
    rating: c.rating,
    score: c.score,
    sessions: c.sessions,
    lastTaughtAt: c.scoringSince && (!c.lastTaughtAt || c.scoringSince > c.lastTaughtAt) ? c.scoringSince : c.lastTaughtAt,
    latestSession: c.latestSession,
    scoring: c.scoringSince != null,
  }));
  const history = sessionHistory(classroomId);
  const live = history.find((h) => h.session.status === "live")?.session;
  const latest = history.find((h) => h.report);
  const reading = isReadingMaterial(materials);

  // A brand-new classroom shows only the setup cards (from the layout) until it has material or concepts.
  const settingUp = !materials.length && !concepts.length && !(await cookies()).has(setupHiddenCookie(classroomId));
  if (settingUp) return null;

  const nextIndex = nextConceptIndex(concepts);
  const next = concepts[nextIndex];
  const title = next?.title ?? (reading ? "Reading your material…" : materials.length ? "No concepts yet" : "What are you teaching?");
  const action = live
    ? { label: "Back to class", href: `/live/${live.id}` }
    : next
      ? {
          label: next.rating !== "untaught" ? "Teach it again" : progress.taught ? "Keep teaching" : "Start teaching",
          href: `${base}/sessions/new?concept=${next.id}`,
        }
      : materials.length && !reading
        ? { label: "Add concepts", href: `${base}/concepts` }
        : null;

  return (
    <>
      <RefreshWhile active={reading || history.some((h) => h.session.status === "ended" || h.session.status === "scoring")} />
      {/* With concepts this page is the library itself; data-library takes away the sheet (globals.css). */}
      {concepts.length > 0 && <LibraryCanvas key={concepts.length} stops={concepts.length + 1} />}
      <div className={concepts.length ? "classroom-grid" : undefined} data-library={concepts.length ? "" : undefined}>
        <StartCard
          classroomId={classroomId}
          title={title}
          action={action}
          busy={!next && reading}
          students={students.map((s) => ({
            id: s.id,
            settings: {
              name: s.name,
              avatar: s.avatar,
              persona: s.persona,
              personaNotes: s.personaNotes,
              knowledgeLevel: s.knowledgeLevel,
              voiceId: s.voiceId,
            },
          }))}
          materials={materials.map((m) => ({ id: m.id, filename: m.filename, kind: m.kind }))}
          presets={listPresets().map(toPickView)}
          saved={listSavedStudents().map(toPickView)}
        />

        {history.length > 0 && (
          <aside className="classroom-notes">
            <Panel className="bg-paper p-5">
              <h2 className="text-h2">Past classes</h2>
              <ul className="mt-2 divide-y divide-line">
                {history.slice(0, SHOWN).map(({ session: s, report }) => (
                  <li key={s.id}>
                    <Link
                      href={s.status === "live" ? `/live/${s.id}` : `${base}/sessions/${s.id}/report`}
                      className="flex min-h-11 items-center justify-between gap-3 hover:underline"
                    >
                      <span className="font-medium">{day(s.startedAt)}</span>
                      {report ? (
                        <span className="font-display text-[28px]">{report.overall}</span>
                      ) : (
                        <span className="text-small text-ink-muted">
                          {s.status === "live" ? "In progress" : s.status === "scoring_failed" ? "Not scored" : "Scoring…"}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
              {history.length > SHOWN && (
                <Link href={`${base}/sessions`} className="mt-2 flex min-h-11 items-center text-body font-medium underline underline-offset-4">
                  See all {history.length}
                </Link>
              )}
            </Panel>

            {latest?.report && (
              <Panel className="bg-paper p-5">
                <h2 className="text-h2">Your last scores</h2>
                <dl className="mt-2 flex flex-col gap-2">
                  {METRICS.filter((m) => latest.report![m] >= 0).map((m) => (
                    <div key={m}>
                      <div className="flex justify-between gap-3">
                        <dt>{METRIC_LABELS[m].label}</dt>
                        <dd className="font-semibold tabular-nums">{latest.report![m]}</dd>
                      </div>
                      <div className="h-2 overflow-hidden bg-line" aria-hidden>
                        <div className="h-full bg-accent" style={{ width: `${latest.report![m]}%` }} />
                      </div>
                    </div>
                  ))}
                </dl>
                <Link href={`${base}/progress`} className="mt-3 flex min-h-11 items-center text-body font-medium underline underline-offset-4">
                  See progress
                </Link>
              </Panel>
            )}
          </aside>
        )}

        {concepts.length > 0 && (
          <section id="road" aria-labelledby="road-title" className="classroom-road scroll-mt-6">
            <div className="pixel-frame mx-auto mb-3 flex w-fit items-center gap-3 bg-paper py-1 pl-4 pr-1 text-ink">
              <h2 id="road-title" className="text-h2">
                Concepts
              </h2>
              <p className="text-small text-ink-muted">
                {progress.taught} of {progress.total} taught
              </p>
              <Link
                href={`${base}/concepts`}
                aria-label="Edit concepts"
                title="Edit concepts"
                className="flex h-11 w-11 items-center justify-center text-ink-muted transition-colors duration-150 hover:bg-panel-hover hover:text-ink"
              >
                <Pencil size={16} strokeWidth={2} aria-hidden />
              </Link>
            </div>
            <ConceptRoad classroomId={classroomId} concepts={concepts} nextIndex={nextIndex} walker={students[0]?.avatar ?? null} />
          </section>
        )}
      </div>
    </>
  );
}
