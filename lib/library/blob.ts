import type { BlobVariant } from "@/lib/students/types";
import { mix, OUTLINE, recorder, type Rect } from "./pixels";

/** Blob fill colours (SPEC §2 presets): distinct hues kept away from the classroom palette. */
export const BLOB_FILLS: Record<BlobVariant, string> = {
  round: "#5FA8A0",
  tall: "#D98260",
  wide: "#7C8CD6",
  drop: "#A3A85A",
  square: "#B07AA8",
  bean: "#E0B04F",
};
export const BLOB_VARIANTS = Object.keys(BLOB_FILLS) as BlobVariant[];

export type BlobFace = "idle" | "blink" | "read" | "happy" | "thinking" | "raised" | "confused";
export type BlobExtra = "none" | "glasses" | "scarf" | "backpack" | "hat";
export const BLOB_EXTRAS: BlobExtra[] = ["none", "glasses", "scarf", "backpack", "hat"];

export type BlobPose = {
  dir?: "down" | "up" | "left" | "right";
  /** 1 and 2 lift one foot each while walking. */
  step?: 0 | 1 | 2;
  /** 1 and 2 are the two frames of a raised, waving arm. */
  arm?: 0 | 1 | 2;
  face?: BlobFace;
  /** Colour of a book being carried. */
  book?: string;
  extra?: BlobExtra;
};

/** The canvas every blob is drawn on; feet rest at BLOB_FEET. */
export const BLOB_W = 30;
export const BLOB_H = 34;
export const BLOB_FEET = 32;

/** Half width, height, how far down the curve runs, and how square it is. */
const SHAPE: Record<BlobVariant, [number, number, number, number]> = {
  round: [8, 16, 0.62, 2],
  tall: [6, 20, 0.4, 2],
  wide: [10, 13, 0.7, 2.2],
  drop: [8, 18, 0, 0],
  square: [7.5, 16, 0.14, 2],
  bean: [7.5, 17, 0.5, 2],
};
const EYE = "#1b1424";
const CREAM = "#fff3d3";

/** Pixel art for one student. The raised arm is separate so it can wave on its own. */
export function blobSprite(variant: BlobVariant, pose: BlobPose = {}): { body: Rect[]; arm: Rect[] } {
  const { dir = "down", step = 0, arm = 0, face = "idle", book, extra = "none" } = pose;
  const { rects: body, paint: p } = recorder();
  const { rects: armRects, paint: pa } = recorder();
  const fill = BLOB_FILLS[variant];
  const dark = mix(fill, OUTLINE, 0.72);
  const shade = mix(fill, "#3a2050", 0.28);
  const shine = mix(fill, "#ffffff", 0.35);
  const blush = mix(fill, "#ff6f7d", 0.5);
  const [w, h, curve, power] = SHAPE[variant];
  const X = BLOB_W / 2;
  const bottom = step ? 29 : 30;
  const top = bottom - h;

  // Left and right edge of each row of the body.
  const rows: [number, number][] = [];
  for (let j = 0; j < h; j++) {
    const t = (j + 0.5) / h;
    let half = w;
    if (variant === "drop") half = t < 0.6 ? w * (t / 0.6) ** 0.8 : w;
    else if (t < curve) half = w * (1 - (1 - t / curve) ** power) ** (1 / power);
    if (t > 0.93) half -= 1;
    const lean = variant === "bean" ? Math.round(Math.sin(t * 3) * -1.6 + 0.8) : 0;
    rows.push([Math.round(X - half) + lean, Math.round(X + half) + lean]);
  }

  for (const [x, lift] of [
    [X - 5, step === 1 ? 2 : 0],
    [X + 1, step === 2 ? 2 : 0],
  ]) {
    p(x, 30 - lift, 4, 3, dark);
    p(x + 1, 30 - lift, 2, 1, shade);
  }

  const mid = top + Math.round(h * 0.55);
  const [left, right] = rows[Math.round(h * 0.55)];
  const armDown = (x: number) => {
    p(x - 1, mid - 1, 4, 6, dark);
    p(x, mid, 2, 4, fill);
  };
  armDown(left - 2);
  if (arm) {
    const sway = arm - 1;
    pa(right - 1 + sway, mid - 11, 5, 12, dark);
    pa(right + sway, mid - 10, 3, 11, fill);
    pa(right - 2 + sway * 2, mid - 14, 6, 5, dark);
    pa(right - 1 + sway * 2, mid - 13, 4, 3, fill);
  } else armDown(right);

  if (extra === "backpack" && dir !== "up") {
    p(left - 2, mid - 5, 4, 9, dark);
    p(left - 1, mid - 4, 2, 7, "#d1503f");
  }

  rows.forEach(([l, r], j) => p(l - 1, top + j, r - l + 2, 1, dark));
  p(rows[0][0], top - 1, rows[0][1] - rows[0][0], 1, dark);
  const last = rows[h - 1];
  p(last[0], bottom, last[1] - last[0], 1, dark);
  rows.forEach(([l, r], j) => {
    p(l, top + j, r - l, 1, j > h - 3 ? shade : fill);
    if (j > 1) p(r - 2, top + j, 2, 1, shade);
  });
  const shineY = top + Math.max(2, Math.round(h * 0.16));
  const shineX = rows[shineY - top + 1][0] + 2;
  p(shineX, shineY + 1, 2, 2, shine);
  p(shineX + 1, shineY, 2, 1, shine);

  if (dir !== "up") {
    const turn = dir === "left" ? -3 : dir === "right" ? 3 : 0;
    const eyeY = top + Math.round(h * (variant === "tall" ? 0.34 : variant === "drop" ? 0.52 : 0.42));
    const eyes = [X - 4 + turn, X + 2 + turn];
    const mouth = X + turn;
    if (face === "happy") {
      for (const e of eyes) {
        p(e, eyeY + 1, 1, 1, EYE);
        p(e + 1, eyeY, 1, 1, EYE);
        p(e + 2, eyeY + 1, 1, 1, EYE);
      }
      p(mouth - 2, eyeY + 4, 4, 1, EYE);
      p(mouth - 1, eyeY + 5, 3, 1, EYE);
    } else if (face === "blink" || face === "read") {
      for (const e of eyes) p(e, eyeY + 2, 2, 1, EYE);
      p(mouth - 1, eyeY + 5, 2, 1, EYE);
    } else {
      const look = face === "thinking" ? -1 : 0;
      for (const e of eyes) {
        p(e, eyeY + look, 2, 3, EYE);
        p(e, eyeY + look, 1, 1, "#ffffff");
      }
      if (face === "raised") p(mouth - 2, eyeY + 4, 4, 2, EYE);
      else if (face === "thinking") p(mouth - 1, eyeY + 5, 3, 1, EYE);
      else if (face === "confused") {
        // One brow up and a wobbly mouth: puzzled, not angry.
        p(eyes[0] - 1, eyeY - 3, 3, 1, EYE);
        p(eyes[1], eyeY - 2, 3, 1, EYE);
        p(mouth - 2, eyeY + 5, 2, 1, EYE);
        p(mouth, eyeY + 4, 2, 1, EYE);
      } else {
        p(mouth - 1, eyeY + 5, 2, 1, EYE);
        p(mouth - 2, eyeY + 4, 1, 1, EYE);
        p(mouth + 1, eyeY + 4, 1, 1, EYE);
      }
    }
    p(eyes[0] - 1, eyeY + 3, 1, 1, blush);
    p(eyes[1] + 2, eyeY + 3, 1, 1, blush);
    if (extra === "glasses")
      for (const e of eyes) {
        p(e - 1, eyeY - 1, 4, 1, CREAM);
        p(e - 1, eyeY + 3, 4, 1, CREAM);
        p(e - 2, eyeY, 1, 3, CREAM);
        p(e + 3, eyeY, 1, 3, CREAM);
      }
  } else if (extra === "backpack") {
    p(X - 5, mid - 6, 10, 11, dark);
    p(X - 4, mid - 5, 8, 9, "#d1503f");
    p(X - 4, mid - 1, 8, 1, "#8c2f2c");
    p(X - 1, mid, 2, 2, "#ffe45c");
  }

  if (extra === "scarf") {
    const j = Math.round(h * 0.68);
    const [l, r] = rows[j];
    p(l - 1, top + j, r - l + 2, 3, "#f3e3bd");
    for (let i = l; i < r; i += 4) p(i, top + j, 2, 3, "#c94b43");
    p(r - 4, top + j + 3, 3, 4, "#c94b43");
  }
  if (extra === "hat") {
    const [l, r] = rows[2];
    p(l - 1, top - 3, r - l + 2, 5, OUTLINE);
    p(l, top - 2, r - l, 3, "#3f6db5");
    p(l, top, r - l, 1, "#ffe45c");
    p(X - 1, top - 6, 3, 3, CREAM);
  }
  if (book && dir !== "up") {
    const bx = X - 5 + (dir === "left" ? -3 : dir === "right" ? 3 : 0);
    const by = bottom - 7;
    p(bx - 1, by - 1, 12, 8, OUTLINE);
    p(bx, by, 10, 6, book);
    p(bx, by, 10, 1, mix(book, "#ffffff", 0.35));
    p(bx + 4, by + 1, 2, 5, mix(book, OUTLINE, 0.4));
  }
  return { body, arm: armRects };
}
