import { bitmap, OUTLINE, recorder, type Rect } from "./pixels";

/** Pixel speech-bubble emotes that pop up over a student's head (docs/DESIGN.md "Emotes"). */
export const EMOTE_NAMES = ["alert", "question", "dots", "heart", "scribble", "note", "smile", "sweat", "wait", "sleepy"] as const;
export type EmoteName = (typeof EMOTE_NAMES)[number];

const INK = "#2b1519";
const COLORS: Record<string, string> = {
  "#": INK,
  r: "#e0453f",
  R: "#a82a35",
  w: "#ffffff",
  b: "#4a9be8",
  B: "#2c62b8",
  p: "#ff9aa6",
  y: "#f2b632",
  v: "#7a5bd0",
};

const ART: Record<EmoteName, readonly string[]> = {
  alert: ["rrr", "rrr", "rrr", "rrr", "rrr", ".r.", "...", "rrr", "rrr"],
  question: [".bbbbb.", "bbBBBbb", "bb...bb", "....bbb", "...bbb.", "...bb..", ".......", "...bb..", "...bb.."],
  dots: ["##..##..##", "##..##..##"],
  heart: [".rr...rr.", "rwwr.rrrr", "rwrrrrrrr", "rrrrrrrrr", ".rrrrrrR.", "..rrrrR..", "...rrR...", "....R...."],
  scribble: ["..#####..", ".#.....#.", "#..###..#", "#.#...#.#", "#.#.#.#.#", "#.#..##.#", "#..#....#", ".#..####.", "..#......"],
  note: ["...vvvvvv", "...vvvvvv", "...v....v", "...v....v", "...v....v", ".vvv..vvv", "vvvv.vvvv", ".vv...vv."],
  smile: [".##...##.", "#..#.#..#", ".........", "pp.....pp", "..#...#..", "...###..."],
  sweat: ["...b...", "...b...", "..bbb..", "..bbb..", ".bwbbb.", ".bwbbB.", ".bbbbB.", "..bBB.."],
  wait: ["#######", ".#yyy#.", ".#yyy#.", "..#y#..", "...#...", "..#y#..", ".#.y.#.", ".#yyy#.", "#######"],
  sleepy: ["#####.....", "...#......", "..#.......", ".#........", "#####.####", "........#.", ".......#..", "......####"],
};

export const EMOTE_W = 19;
export const EMOTE_H = 19;

/** The bubble with its picture, tail pointing down at the student. */
export function emoteSprite(name: EmoteName): Rect[] {
  const { rects, paint: p } = recorder();
  // Outline, then the white inside, each with stepped corners.
  p(2, 0, 15, 15, OUTLINE);
  p(1, 1, 17, 13, OUTLINE);
  p(0, 2, 19, 11, OUTLINE);
  p(7, 15, 5, 1, OUTLINE);
  p(8, 16, 3, 1, OUTLINE);
  p(9, 17, 1, 1, OUTLINE);
  p(2, 1, 15, 13, "#fffdf5");
  p(1, 2, 17, 11, "#fffdf5");
  p(8, 14, 3, 1, "#fffdf5");
  p(9, 15, 1, 1, "#fffdf5");
  p(2, 13, 15, 1, "#e3d5c0");

  const rows = ART[name];
  const x = Math.floor((EMOTE_W - rows[0].length) / 2);
  const y = 1 + Math.floor((13 - rows.length) / 2);
  for (const [key, color] of Object.entries(COLORS)) {
    bitmap(p, rows.map((r) => [...r].map((c) => (c === key ? "#" : ".")).join("")), x, y, color);
  }
  return rects;
}
