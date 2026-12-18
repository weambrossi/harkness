import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import type { MaterialChunk } from "@/db/schema";
import { getMaterial, listChunks } from "@/lib/server/material/service";
import { ensureNotes } from "@/lib/server/material/notes";
import { progressOf } from "@/lib/server/material/progress";
import { agentTopic, sourceLabel, type MaterialNotes } from "@/lib/material/notes";
import { locatorLabel, type Locator } from "@/lib/material/types";
import { Panel } from "@/components/shell/page-container";
import { NotesProgress } from "@/components/material/notes-progress";
import { ScrollToChunk } from "@/components/material/scroll-to-chunk";
import { cn } from "@/lib/utils";

const VIEWS = [
  { key: "outline", label: "Outline", hint: "The short version, for you." },
  { key: "agents", label: "Agent JSON", hint: "The full detail, structured for your AI students and the class reviewer." },
  { key: "text", label: "Original text", hint: "Everything Harkness pulled out of the file, word for word." },
] as const;
type View = (typeof VIEWS)[number]["key"];

/**
 * One file, split by reader: a short outline for the Teacher, JSON for the
 * agents, and the raw text only when asked for. `?chunk=` (source links)
 * highlights the topic that covers the cited passage.
 */
export default async function MaterialViewerPage({
  params,
  searchParams,
}: PageProps<"/classrooms/[classroomId]/material/[materialId]">) {
  const { classroomId, materialId } = await params;
  const query = await searchParams;
  const view: View = VIEWS.find((v) => v.key === query.view)?.key ?? "outline";

  ensureNotes(classroomId);
  const material = getMaterial(materialId);
  if (!material || material.classroomId !== classroomId) notFound();
  const chunks = listChunks(materialId);
  const target = chunks.find((c) => c.id === query.chunk);
  const locators = new Map(chunks.map((c) => [c.id, c.locator]));
  const mono = material.kind === "code";
  const base = `/classrooms/${classroomId}/material/${materialId}`;
  const notes = material.notes;
  const waiting = <NotesProgress classroomId={classroomId} materialId={materialId} lines={progressOf(materialId)} />;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link href={`/classrooms/${classroomId}/material`} className="flex items-center gap-1 self-start text-small text-ink-muted hover:text-ink">
          <ArrowLeft size={14} strokeWidth={1.5} aria-hidden /> Material
        </Link>
        <h2 className="text-h1">{notes?.subject ?? material.filename}</h2>
        <a
          href={`/api/classrooms/${classroomId}/material/${materialId}`}
          target="_blank"
          rel="noreferrer"
          className="flex max-w-full items-center gap-1.5 self-start text-small text-ink-muted hover:text-ink"
        >
          <span className="truncate">Open {material.filename}</span>
          <ExternalLink size={13} strokeWidth={1.5} className="shrink-0" aria-hidden />
        </a>
      </div>

      {chunks.length === 0 ? (
        <p className="text-body text-ink-muted">{material.error ?? "No text has been extracted from this file yet."}</p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <nav aria-label="Ways to view this file" className="flex gap-5 border-b border-line">
              {VIEWS.map((v) => (
                <Link
                  key={v.key}
                  href={v.key === "outline" ? base : `${base}?view=${v.key}`}
                  scroll={false}
                  aria-current={v.key === view ? "page" : undefined}
                  className={cn(
                    "-mb-px border-b-2 pb-2 text-body",
                    v.key === view ? "border-ink font-medium text-ink" : "border-transparent text-ink-muted hover:text-ink",
                  )}
                >
                  {v.label}
                </Link>
              ))}
            </nav>
            <p className="text-small text-ink-muted">{VIEWS.find((v) => v.key === view)!.hint}</p>
          </div>

          {view === "outline" && (
            <>
              {target && !notes?.topics.some((t) => t.sources.includes(target.id)) && (
                <section id={`c-${target.id}`} className="scroll-mt-24 rounded-lg bg-[color-mix(in_srgb,var(--accent)_22%,var(--panel))] px-6 py-5">
                  <p className="mb-2 text-h3">From the original, {locatorLabel(target.locator).toLowerCase()}</p>
                  <ChunkText chunk={target} mono={mono} />
                </section>
              )}
              {notes ? <Outline notes={notes} locators={locators} cited={target} mono={mono} /> : waiting}
              {target && <ScrollToChunk id={`c-${target.id}`} />}
            </>
          )}

          {view === "agents" &&
            (notes ? (
              <pre tabIndex={0} className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-panel px-6 py-5 font-mono text-small">
                {JSON.stringify(
                  { file: material.filename, subject: notes.subject, topics: notes.topics.map((t) => agentTopic(t, found(t.sources, locators))) },
                  null,
                  2,
                )}
              </pre>
            ) : (
              waiting
            ))}

          {view === "text" && (
            <>
              {material.kind === "image" && (
                // eslint-disable-next-line @next/next/no-img-element -- local, user-uploaded file
                <img
                  src={`/api/classrooms/${classroomId}/material/${materialId}`}
                  alt={material.filename}
                  className="max-h-[480px] w-full rounded-lg border border-line bg-panel object-contain"
                />
              )}
              <Panel className="divide-y divide-line">
                {chunks.map((c) => (
                  <section key={c.id} id={`c-${c.id}`} className="scroll-mt-24 px-6 py-5">
                    <p className="mb-2 text-small font-medium text-ink-muted">{locatorLabel(c.locator)}</p>
                    <ChunkText chunk={c} mono={mono} />
                  </section>
                ))}
              </Panel>
            </>
          )}
        </>
      )}
    </div>
  );
}

const found = (ids: string[], locators: Map<string, Locator>) => ids.flatMap((id) => locators.get(id) ?? []);

function Outline({
  notes,
  locators,
  cited,
  mono,
}: {
  notes: MaterialNotes;
  locators: Map<string, Locator>;
  cited?: MaterialChunk;
  mono: boolean;
}) {
  const citedTopic = cited ? notes.topics.findIndex((t) => t.sources.includes(cited.id)) : -1;
  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-[65ch] text-[17px] leading-7">{notes.overview}</p>
      <Panel className="divide-y divide-line overflow-hidden">
        {notes.topics.map((t, i) => (
          <section
            key={i}
            id={cited && i === citedTopic ? `c-${cited.id}` : undefined}
            className={cn("flex scroll-mt-24 flex-col gap-2 px-6 py-5", i === citedTopic && "bg-[color-mix(in_srgb,var(--accent)_22%,var(--panel))]")}
          >
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="text-h2">{t.title}</h3>
              <span className="shrink-0 text-small text-ink-muted">{sourceLabel(found(t.sources, locators))}</span>
            </div>
            <p className="max-w-[65ch] text-body">{t.summary}</p>
            <ul className="max-w-[65ch] list-disc pl-5 text-body text-ink-muted marker:text-ink-faint">
              {t.keyPoints.map((k, j) => (
                <li key={j}>{k}</li>
              ))}
            </ul>
            {cited && i === citedTopic && (
              <details className="mt-1 text-small">
                <summary className="cursor-pointer font-medium">Exact text from {locatorLabel(cited.locator).toLowerCase()}</summary>
                <div className="mt-2">
                  <ChunkText chunk={cited} mono={mono} />
                </div>
              </details>
            )}
          </section>
        ))}
      </Panel>
    </div>
  );
}

function ChunkText({ chunk, mono }: { chunk: MaterialChunk; mono: boolean }) {
  return <div className={cn("whitespace-pre-wrap break-words", mono ? "font-mono text-small" : "text-body")}>{chunk.text}</div>;
}
