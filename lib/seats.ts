/**
 * Seat positions around the Harkness table, seen from the head of the table
 * (docs/DESIGN.md "Teacher's-eye view"): students sit along the far end and
 * both sides, facing the Teacher.
 *
 * Coordinates are fractions of the stage (x: 0 left → 1 right, y: 0 top → 1
 * bottom). `scale` shrinks far seats slightly for perspective; `z` orders
 * rendering so nearer seats draw on top.
 */
export type Seat = { x: number; y: number; scale: number; z: number };

/** The table ellipse, as fractions of the stage. */
export const TABLE = { cx: 0.5, cy: 0.56, rx: 0.36, ry: 0.22 };

export function seats(n: number): Seat[] {
  if (n <= 0) return [];
  // Spread seats along the upper ~250° of the ellipse, from near-left, over the
  // far end, to near-right. Angle 90° (pointing up) is the middle of the far end.
  const span = n === 1 ? 0 : Math.min(250, 60 + n * 30);
  const start = 90 + span / 2;
  const step = n === 1 ? 0 : span / (n - 1);
  const out: Seat[] = [];
  for (let i = 0; i < n; i++) {
    const deg = start - step * i;
    const rad = (deg * Math.PI) / 180;
    const x = TABLE.cx + Math.cos(rad) * (TABLE.rx + 0.06);
    const y = TABLE.cy - Math.sin(rad) * (TABLE.ry + 0.1);
    // Far (top) seats are smaller; near seats are larger.
    const depth = (y - (TABLE.cy - TABLE.ry - 0.1)) / (2 * (TABLE.ry + 0.1));
    const scale = 0.82 + depth * 0.3;
    out.push({ x: round(x), y: round(y), scale: round(scale), z: Math.round(depth * 100) });
  }
  return out;
}

const round = (v: number) => Math.round(v * 1000) / 1000;
