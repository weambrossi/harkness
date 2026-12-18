/** Small helpers shared by everything drawn in the pixel library (docs/DESIGN.md "The library"). */

/** One flat block of pixels. Sprites are lists of these, so canvas and SVG can draw the same art. */
export type Rect = { x: number; y: number; w: number; h: number; c: string };
/** Draws one block; coordinates are rounded to whole pixels. */
export type Paint = (x: number, y: number, w: number, h: number, c: string) => void;

/** Dark plum outline used around every sprite. */
export const OUTLINE = "#2b1519";

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Blends two #rrggbb colours; t = 0 gives a, 1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const to = channels(b);
  return "#" + channels(a).map((v, i) => Math.round(v + (to[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

/** A painter that records rects instead of drawing them. */
export function recorder(): { rects: Rect[]; paint: Paint } {
  const rects: Rect[] = [];
  const paint: Paint = (x, y, w, h, c) => {
    const r = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), c };
    if (r.w > 0 && r.h > 0) rects.push(r);
  };
  return { rects, paint };
}

/** A filled ellipse made of one-pixel rows. */
export function ellipse(paint: Paint, cx: number, cy: number, rx: number, ry: number, c: string) {
  for (let j = -Math.ceil(ry); j <= ry; j++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / ry) ** 2)));
    if (half) paint(Math.round(cx) - half, Math.round(cy) + j, half * 2, 1, c);
  }
}

/** Paints a bitmap written as rows of "#" and "." */
export function bitmap(paint: Paint, rows: readonly string[], x: number, y: number, c: string) {
  rows.forEach((row, j) => [...row].forEach((k, i) => k === "#" && paint(x + i, y + j, 1, 1, c)));
}

/** Repeatable random numbers, so the library looks the same on every visit. */
export function seededRandom(seed: number) {
  let s = seed % 2147483647 || 1;
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return {
    next,
    int: (a: number, b: number) => a + Math.floor(next() * (b - a + 1)),
    pick: <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)],
  };
}
export type Random = ReturnType<typeof seededRandom>;

/** A stable 0–1 value for a grid cell. */
export function hash(a: number, b: number) {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5;
  return n - Math.floor(n);
}
