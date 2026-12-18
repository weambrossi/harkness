import type { Rating } from "@/lib/scoring/strength";

/** The winding concept road on a classroom's home page (docs/DESIGN.md "Concept road"). */

/** Vertical distance between stops, and from the top edge to the first one (px). */
export const ROAD_STEP = 124;
export const ROAD_TOP = 48;

/** Where stop `i` sits: x in % of the road's width, y in px. It never lands mid-road, so its label always has a wide side. */
export function roadStop(i: number): { x: number; y: number } {
  return { x: Math.round(50 - 30 * Math.cos((i * Math.PI) / 3)), y: ROAD_TOP + i * ROAD_STEP };
}

/** SVG path through stops 0..count-1, for a viewBox 100 wide and 1 unit per px tall. */
export function roadPath(count: number): string {
  let d = "";
  for (let i = 0; i < count; i++) {
    const { x, y } = roadStop(i);
    if (i === 0) d = `M ${x} ${y}`;
    else {
      const prev = roadStop(i - 1);
      d += ` C ${prev.x} ${prev.y + ROAD_STEP / 2} ${x} ${y - ROAD_STEP / 2} ${x} ${y}`;
    }
  }
  return d;
}

type Teachable = { rating: Rating | "untaught"; score: number | null };

/**
 * Index of the concept to teach next: the one after the furthest concept
 * taught, else the first one skipped, else (all taught) the weakest. -1 when there are none.
 */
export function nextConceptIndex(concepts: Teachable[]): number {
  if (!concepts.length) return -1;
  const untaught = (c: Teachable) => c.rating === "untaught";
  const furthest = concepts.findLastIndex((c) => !untaught(c));
  const ahead = concepts.findIndex((c, i) => i > furthest && untaught(c));
  if (ahead >= 0) return ahead;
  const skipped = concepts.findIndex(untaught);
  if (skipped >= 0) return skipped;
  return concepts.reduce((low, c, i) => ((c.score ?? 0) < (concepts[low].score ?? 0) ? i : low), 0);
}
