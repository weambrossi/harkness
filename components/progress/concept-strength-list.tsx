import { Panel } from "@/components/shell/page-container";
import type { Rating } from "@/lib/scoring/strength";

/**
 * Strength chips in the classroom colour at three intensities
 * (DESIGN: ~25% weak, ~55% okay, 100% strong), always with a text label
 * so colour is never the only signal.
 */
const INTENSITY: Record<Rating, number> = { weak: 25, okay: 55, strong: 100 };
const LABEL: Record<Rating | "untaught", string> = { strong: "Strong", okay: "Okay", weak: "Weak", untaught: "Not taught" };

export function StrengthChip({ rating, color }: { rating: Rating | "untaught"; color: string }) {
  if (rating === "untaught") {
    return <span className="inline-flex h-6 items-center rounded-sm border border-dashed border-line px-2 text-small text-ink-muted">{LABEL.untaught}</span>;
  }
  return (
    <span
      className="inline-flex h-6 items-center rounded-sm px-2 text-small font-medium"
      style={{
        background: `color-mix(in srgb, ${color} ${INTENSITY[rating]}%, var(--panel))`,
        color: rating === "strong" ? "var(--sticky-ink)" : "var(--ink)",
      }}
    >
      {LABEL[rating]}
    </span>
  );
}

export function ConceptStrengthList({
  concepts,
  color,
}: {
  concepts: { id: string; title: string; rating: Rating | "untaught"; score: number | null; sessions: number }[];
  color: string;
}) {
  if (!concepts.length) return <p className="text-body text-ink-muted">This classroom has no concepts.</p>;
  return (
    <Panel className="divide-y divide-line">
      {concepts.map((c, i) => (
        <div key={c.id} className="flex items-center gap-3 px-4 py-2.5">
          <span className="w-6 text-small tabular-nums text-ink-muted">{i + 1}.</span>
          <span className="flex-1">{c.title}</span>
          {c.sessions > 0 && (
            <span className="text-small text-ink-faint">
              {c.sessions} session{c.sessions === 1 ? "" : "s"}
            </span>
          )}
          <StrengthChip rating={c.rating} color={color} />
        </div>
      ))}
    </Panel>
  );
}
