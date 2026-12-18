import type { Rating } from "@/lib/scoring/strength";

/** The winding concept road on a classroom's home page (docs/DESIGN.md "Concept road"). */

/** Sideways offset of each stop from the road's centre line (px), repeating every 8 stops. */
const SWING = [0, -48, -71, -48, 0, 48, 71, 48];
/** Distance between the centres of neighbouring stops (px), the same all the way down. */
export const ROAD_GAP = 90;
/** From the top edge to the first stop's centre (px). */
const ROAD_TOP = 40;

/** Centres of the first `count` stops: x in px from the road's centre line, y in px from its top. */
export function roadStops(count: number): { x: number; y: number }[] {
  const stops: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const x = SWING[i % SWING.length];
    const prev = stops[i - 1];
    // Steeper where the road turns, so stops stay evenly spaced along the curve.
    stops.push({ x, y: prev ? Math.round(prev.y + Math.sqrt(ROAD_GAP ** 2 - (x - prev.x) ** 2)) : ROAD_TOP });
  }
  return stops;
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
