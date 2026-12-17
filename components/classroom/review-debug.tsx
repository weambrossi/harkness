"use client";

import type { SessionEvent } from "@/lib/session/types";

/** ?debug=1 overlay: what each class review saw and decided (TASKS T4.13). */
export function ReviewDebug({ events, names }: { events: SessionEvent[]; names: Record<string, string> }) {
  const reviews = events.filter((e) => e.type === "review_completed").slice(-5).reverse();
  const judged = events.filter((e) => e.type === "answer_judged").slice(-3).reverse();
  return (
    <div className="pointer-events-auto fixed left-3 top-14 z-50 max-h-[70vh] w-80 overflow-y-auto rounded-md border border-line bg-panel p-3 text-small shadow-pop">
      <p className="mb-2 text-label text-ink-muted">Review debug</p>
      {reviews.length === 0 && <p className="text-ink-muted">No reviews yet.</p>}
      {reviews.map((e) => {
        if (e.type !== "review_completed") return null;
        const p = e.payload;
        return (
          <div key={e.id} className="mb-3 border-b border-line pb-2">
            <p className="text-ink-muted">
              {p.latencyMs} ms · {p.model || "—"} · break: {p.naturalBreak ? "yes" : "no"}
              {p.error && <span className="text-danger"> · {p.error}</span>}
            </p>
            {p.issues.map((i, k) => (
              <p key={k}>
                <strong className="font-medium">{i.kind}</strong>: {i.teacherStatement}
              </p>
            ))}
            {p.candidates.map((c, k) => (
              <p key={k} className={p.raisedQuestionIds.length && c.urge > 0 ? "" : "text-ink-muted"}>
                {names[c.studentId] ?? c.studentId} · {c.trigger} · urge {c.urge.toFixed(2)}
                {c.isHint ? " · hint" : ""}: “{c.question}”
              </p>
            ))}
            <p className="text-ink-muted">raised: {p.raisedQuestionIds.length}</p>
          </div>
        );
      })}
      {judged.map((e) =>
        e.type === "answer_judged" ? (
          <p key={e.id} className="text-ink-muted">
            judge: {e.payload.resolved ? "resolved" : "unresolved"} ({e.payload.confidence.toFixed(2)}) · {e.payload.latencyMs} ms
          </p>
        ) : null,
      )}
    </div>
  );
}
