import type { Rating } from "@/lib/scoring/strength";
import { bitmap, ellipse, mix, OUTLINE, recorder, type Rect } from "./pixels";

/** Chunky pixel icons. Each mastery tier has its own shape, so colour is never the only signal. */
export const PIXEL_ICONS = {
  strong: ["........#", ".......##", "......##.", "#....##..", "##..##...", ".####....", "..##....."],
  weak: ["....#....", "...###...", "...#.#...", "..##.##..", "..##.##..", ".#######.", ".###.###.", "#########"],
  okay: ["......#..", ".#######.", "#.....#..", "#.......#", "..#.....#", ".#######.", "..#......"],
  play: ["##.....", "####...", "######.", "#######", "######.", "####...", "##....."],
  flag: ["#######..", "########.", "#######..", "########.", "#........", "#........", "#........"],
} as const;

export const COIN_W = 44;
export const COIN_H = 38;

/** Face, rim and ink for each kind of stop. They read the same by day and by night. */
export const COIN_COLORS: Record<Rating | "untaught", { face: string; rim: string; ink: string }> = {
  strong: { face: "#4fbf7c", rim: "#23784a", ink: "#10301f" },
  okay: { face: "#ffcf3f", rim: "#bb7a16", ink: "#3a2318" },
  weak: { face: "#f0655a", rim: "#a3302f", ink: "#350d10" },
  untaught: { face: "#fff3d3", rim: "#b99a6d", ink: "#5a4030" },
};

/** A thick round stop on the road. `next` adds the ring that marks what to teach now. */
export function coinSprite(tier: Rating | "untaught", next: boolean): Rect[] {
  const { rects, paint: p } = recorder();
  const { face, rim } = COIN_COLORS[tier];
  if (next) {
    ellipse(p, 22, 18, 21, 17, "#ffffff");
    ellipse(p, 22, 18, 19, 15.5, "#1b2233");
  }
  ellipse(p, 22, 23, 17, 12, OUTLINE);
  ellipse(p, 22, 16, 17, 13, OUTLINE);
  p(5, 16, 34, 7, OUTLINE);
  ellipse(p, 22, 22, 16, 11.5, rim);
  p(6, 16, 32, 6, rim);
  ellipse(p, 22, 15.5, 16, 12, face);
  ellipse(p, 22, 15.5, 13, 9.5, mix(face, rim, 0.28));
  ellipse(p, 22, 16, 12, 9, face);
  p(14, 6, 8, 1, "#ffffff");
  p(11, 7, 4, 1, "#ffffff");
  return rects;
}

export function iconRects(icon: keyof typeof PIXEL_ICONS, color = "currentColor"): Rect[] {
  const { rects, paint } = recorder();
  bitmap(paint, PIXEL_ICONS[icon], 0, 0, color);
  return rects;
}
