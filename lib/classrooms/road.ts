import type { Rating } from "@/lib/scoring/strength";

/**
 * The concept road on a classroom's home page (docs/DESIGN.md "Concept road"),
 * measured in art pixels: one is `--px` CSS pixels, so the road and the library
 * drawn behind it always line up.
 */

/** How far each stop sits to the side of the road's centre line. */
export const ROAD_SWING = 44;
/** Drop from one stop to the next. Half the sideways step, so the carpet follows the isometric floorboards. */
export const ROAD_GAP = 44;
/** From the top of the road to the first stop's centre. */
export const ROAD_TOP = 22;

/** Centres of the first `count` stops: x from the road's centre line, y from its top. */
export function roadStops(count: number): { x: number; y: number }[] {
  return Array.from({ length: count }, (_, i) => ({ x: i % 2 ? ROAD_SWING : -ROAD_SWING, y: ROAD_TOP + i * ROAD_GAP }));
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
