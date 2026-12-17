import Link from "next/link";
import { AlertTriangle, BookOpen, CircleHelp } from "lucide-react";
import { Avatar } from "@/components/avatars/avatar";
import { Highlighter } from "@/components/stationery/highlighter";
import { Panel } from "@/components/shell/page-container";
import { METRIC_LABELS, WEIGHTS, type Metric } from "@/lib/scoring/metrics";
import type { AvatarSpec } from "@/lib/students/types";
import { cn } from "@/lib/utils";

type SourceLink = { href: string | null; label: string } | null;

export type ReportData = {
  mode: "guided" | "open";
  timerMinutes: number;
  startedAt: string;
  overall: number;
  metrics: Record<Metric, number | null>;
  clarityNotes: string;
  concepts: string[];
  questions: {
    id: string;
    student: { name: string; avatar: AvatarSpec };
    text: string;
    answer: string | null;
    status: string;
    wasCalledOn: boolean;
    isFollowUp: boolean;
    isHint: boolean;
    score: number | null;
    feedback: string | null;
  }[];
  gaps: { text: string; concept: string; subtopic: string | null; source: SourceLink }[];
  mistakes: { statement: string; whyWrong: string; atMs: number | null; source: SourceLink }[];
};

function Source({ source }: { source: SourceLink }) {
  if (!source) return null;
  if (!source.href) return <span className="text-small text-ink-faint">{source.label}</span>;
  return (
    <Link href={source.href} className="hl hl-swipe text-small font-medium text-ink">
      {source.label}
    </Link>
  );
}

function clock(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const QUESTION_STATUS: Record<string, string> = {
  resolved: "Resolved",
  unresolved: "Still confused",
  answered: "Answered",
  called_on: "Not answered",
  deferred: "Parked, not answered",
  expired: "Hand went down",
  raised: "Not called on",
};

/** The session report (SPEC §5 "Session report"). */
export function ReportView({ data }: { data: ReportData }) {
  // A parked question whose hand went back up and expired still counts as asked.
  const asked = data.questions.filter((q) => q.wasCalledOn);
  const ignored = data.questions.filter((q) => !q.wasCalledOn);
  const date = new Date(data.startedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col items-start gap-2">
        <p className="text-label text-ink-muted">
          {data.mode === "guided" ? "Guided" : "Open"} · {data.timerMinutes} min · {date}
        </p>
        <div className="flex items-end gap-4">
          <p className="font-display text-[96px] font-bold leading-none tracking-[-0.04em]">
            <Highlighter>{data.overall}</Highlighter>
          </p>
          <p className="pb-3 text-body text-ink-muted">out of 100</p>
        </div>
        {data.mode === "guided" && data.concepts.length > 0 && (
          <p className="text-small text-ink-muted">Concepts: {data.concepts.join(" · ")}</p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-label text-ink-muted">Breakdown</h2>
        <Panel className="divide-y divide-line">
          {(Object.keys(WEIGHTS) as Metric[]).map((m) => {
            const v = data.metrics[m];
            return (
              <div key={m} className="flex items-center gap-4 px-4 py-3">
                <div className="w-52 shrink-0">
                  <p className="font-medium">
                    {METRIC_LABELS[m].label} <span className="text-small font-normal text-ink-faint">{Math.round(WEIGHTS[m] * 100)}%</span>
                  </p>
                  <p className="text-small text-ink-muted">{METRIC_LABELS[m].blurb}</p>
                </div>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-panel-hover" aria-hidden>
                  <div className="h-full rounded-full bg-ink" style={{ width: `${v ?? 0}%` }} />
                </div>
                <span className="w-12 text-right text-h3 tabular-nums">{v ?? "—"}</span>
              </div>
            );
          })}
        </Panel>
        {data.metrics.resolving == null && (
          <p className="text-small text-ink-muted">No hands went up this session, so resolving confusion isn&apos;t scored.</p>
        )}
        {data.clarityNotes && <p className="text-small text-ink-muted">Clarity: {data.clarityNotes}</p>}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-label text-ink-muted">
          <AlertTriangle size={14} strokeWidth={1.5} /> Mistakes
        </h2>
        {data.mistakes.length === 0 ? (
          <p className="text-body text-ink-muted">Nothing you said contradicted the material.</p>
        ) : (
          <Panel className="divide-y divide-line">
            {data.mistakes.map((m, i) => (
              <div key={i} className="flex flex-col gap-1 px-4 py-3">
                <p className="text-body">
                  “{m.statement}”{m.atMs != null && <span className="ml-2 text-small tabular-nums text-ink-faint">{clock(m.atMs)}</span>}
                </p>
                <p className="text-small text-ink-muted">{m.whyWrong}</p>
                <Source source={m.source} />
              </div>
            ))}
          </Panel>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-label text-ink-muted">
          <BookOpen size={14} strokeWidth={1.5} /> Gaps
        </h2>
        {data.gaps.length === 0 ? (
          <p className="text-body text-ink-muted">You covered everything in scope.</p>
        ) : (
          <Panel className="divide-y divide-line">
            {data.gaps.map((g, i) => (
              <div key={i} className="flex flex-col gap-1 px-4 py-3">
                <p className="text-body">{g.text}</p>
                <p className="text-small text-ink-muted">
                  {g.concept}
                  {g.subtopic && ` › ${g.subtopic}`}
                </p>
                <Source source={g.source} />
              </div>
            ))}
          </Panel>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-label text-ink-muted">
          <CircleHelp size={14} strokeWidth={1.5} /> Questions ({asked.length})
        </h2>
        {asked.length === 0 ? (
          <p className="text-body text-ink-muted">You weren&apos;t asked anything this session.</p>
        ) : (
          <Panel className="divide-y divide-line">
            {asked.map((q) => (
              <div key={q.id} className="flex gap-4 px-4 py-4">
                <Avatar avatar={q.student.avatar} name={q.student.name} size={40} showBadge={false} />
                <div className="min-w-0 flex-1">
                  <p className="text-small text-ink-muted">
                    <span className="font-medium text-ink">{q.student.name}</span>
                    {q.isFollowUp && " · follow-up"}
                    {q.isHint && " · hinted at a mistake"}
                  </p>
                  <p className="text-body italic">“{q.text}”</p>
                  <p className="mt-2 text-body">
                    <span className="text-small text-ink-muted">You: </span>
                    {q.answer ?? <span className="text-ink-muted">No answer</span>}
                  </p>
                  {q.feedback && <p className="mt-1 text-small text-ink-muted">Could be clearer: {q.feedback}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-h3 tabular-nums">{q.score ?? "—"}</p>
                  <p
                    className={cn(
                      "text-small",
                      q.status === "unresolved" || q.status === "called_on" || q.status === "deferred" || (q.status === "expired" && !q.answer)
                        ? "text-danger" : "text-ink-muted",
                    )}
                  >
                    {QUESTION_STATUS[q.status] ?? q.status}
                  </p>
                </div>
              </div>
            ))}
          </Panel>
        )}
        {ignored.length > 0 && (
          <p className="text-small text-ink-muted">
            {ignored.length} hand{ignored.length === 1 ? "" : "s"} went down without being called on.
          </p>
        )}
      </section>
    </div>
  );
}
