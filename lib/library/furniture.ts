import { ellipse, hash, mix, OUTLINE, type Paint, type Random } from "./pixels";

/** Sprites and textures for the library, drawn in code so they stay crisp at any size. */

export const WOOD = { light: "#e3a565", top: "#c58049", mid: "#a9643a", front: "#8f4f30", side: "#6b3a26", deep: "#43231c" };
export const BOOKS = ["#b5483c", "#d9793f", "#e2b04a", "#5d8f55", "#3f7f82", "#4a6cae", "#7a5aa0", "#b8587f", "#e9d7ad", "#8c3b34", "#2f5f78", "#c9974a"];
export type RugColors = [field: string, border: string, edge: string];
export const RUGS: Record<"red" | "blue" | "green" | "plum", RugColors> = {
  red: ["#c23c43", "#f0bd55", "#8e2836"],
  blue: ["#3f6d86", "#e9d7ad", "#2d4f68"],
  green: ["#5d7f4e", "#e9d7ad", "#3c5a3c"],
  plum: ["#7d3f58", "#e9c078", "#57293f"],
};

export type Sprite = HTMLCanvasElement;

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

export const painter =
  (g: CanvasRenderingContext2D): Paint =>
  (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };

export function sprite(w: number, h: number, draw: (p: Paint, g: CanvasRenderingContext2D) => void): Sprite {
  const c = makeCanvas(w, h);
  const g = c.getContext("2d")!;
  draw(painter(g), g);
  return c;
}

/** Shelves of books as colours, indexed [height from the floor][across]. */
export function bookTexture(w: number, h: number, rand: Random): string[][] {
  const t = Array.from({ length: h }, () => Array<string>(w).fill(WOOD.side));
  const shelf = 12;
  for (let y0 = 4; y0 + shelf <= h - 1; y0 += shelf) {
    for (let x = 0; x < w; x++) {
      t[y0 - 1][x] = WOOD.top;
      t[y0 - 2][x] = WOOD.front;
      for (let v = 0; v < shelf - 2; v++) t[y0 + v][x] = v > 7 ? "#2a1418" : "#3a1d1e";
    }
    let x = 3;
    while (x < w - 4) {
      const k = rand.next();
      if (k < 0.09) {
        x += rand.int(2, 5);
        continue;
      }
      if (k < 0.15 && x < w - 13) {
        // A few books lying flat.
        const n = rand.int(2, 3);
        for (let b = 0; b < n; b++) {
          const c = rand.pick(BOOKS);
          const l = rand.int(7, 9);
          for (let i = 0; i < l; i++) for (let q = 0; q < 2; q++) t[y0 + b * 2 + q][x + i] = q ? c : mix(c, OUTLINE, 0.35);
        }
        x += 10;
        continue;
      }
      const bw = rand.int(2, 4);
      const bh = rand.int(6, 9);
      const c = rand.pick(BOOKS);
      for (let i = 0; i < bw && x + i < w - 3; i++) {
        for (let v = 0; v < bh; v++) {
          t[y0 + v][x + i] = i === 0 ? mix(c, "#ffffff", 0.22) : i === bw - 1 && bw > 2 ? mix(c, OUTLINE, 0.35) : c;
        }
        if (bh > 7) t[y0 + bh - 3][x + i] = mix(c, "#ffe9a8", 0.6);
      }
      x += bw;
    }
  }
  for (let v = 0; v < h; v++) {
    t[v][0] = t[v][w - 1] = OUTLINE;
    t[v][1] = WOOD.top;
    t[v][2] = t[v][w - 3] = WOOD.front;
    t[v][w - 2] = WOOD.side;
  }
  for (let x = 1; x < w - 1; x++) {
    t[h - 1][x] = WOOD.top;
    t[h - 2][x] = WOOD.mid;
    t[0][x] = OUTLINE;
    t[1][x] = WOOD.side;
  }
  return t;
}

export const lamp = () =>
  sprite(13, 17, (p) => {
    p(4, 14, 5, 3, OUTLINE);
    p(5, 14, 3, 2, "#d79a4e");
    p(6, 8, 1, 6, "#d79a4e");
    p(2, 0, 9, 9, OUTLINE);
    p(1, 4, 11, 5, OUTLINE);
    p(3, 1, 7, 3, "#ffe5a2");
    p(2, 4, 9, 4, "#ffe5a2");
    p(4, 2, 4, 5, "#fffbe0");
    p(2, 7, 9, 1, "#ffcf5a");
  });

export const openBook = () =>
  sprite(14, 8, (p) => {
    p(0, 1, 14, 7, OUTLINE);
    p(1, 1, 6, 5, "#fff3d3");
    p(7, 1, 6, 5, "#f1ddb1");
    p(7, 1, 1, 5, "#b99a6d");
    for (const y of [2, 4]) {
      p(2, y, 4, 1, "#b99a6d");
      p(9, y, 3, 1, "#b99a6d");
    }
  });

export const bookStack = (a: string, b: string) =>
  sprite(13, 10, (p) => {
    p(0, 4, 13, 6, OUTLINE);
    p(1, 0, 11, 5, OUTLINE);
    p(2, 1, 9, 2, a);
    p(2, 3, 9, 1, "#fff3d3");
    p(1, 5, 11, 2, b);
    p(1, 7, 11, 1, "#fff3d3");
    p(1, 8, 11, 1, b);
  });

export const stool = () =>
  sprite(16, 12, (p) => {
    ellipse(p, 8, 4, 8, 4, OUTLINE);
    ellipse(p, 8, 4, 7, 3, WOOD.top);
    p(2, 6, 2, 5, OUTLINE);
    p(12, 6, 2, 5, OUTLINE);
    p(7, 8, 2, 4, OUTLINE);
  });

export const plant = () =>
  sprite(22, 28, (p) => {
    const leaves = [
      [10, 14, 10, -1],
      [11, 14, 10, 1],
      [9, 16, 7, -1],
      [12, 16, 7, 1],
      [11, 15, 12, 0],
      [10, 13, 11, 0],
    ];
    for (const [x, y, l, d] of leaves)
      for (let i = 0; i < l; i++) {
        const px = x + d * i * 0.85;
        const py = y - i + (d ? i * i * 0.07 : 0);
        p(px - 1, py, 3, 2, i % 3 ? "#3e8a4d" : "#2a6440");
        p(px, py, 1, 1, "#74bd5c");
      }
    p(5, 17, 12, 11, OUTLINE);
    p(6, 18, 10, 3, "#e08550");
    p(7, 21, 8, 6, "#b85a38");
    p(7, 21, 2, 6, "#d1713f");
  });

export const globe = () =>
  sprite(17, 24, (p) => {
    p(4, 21, 9, 3, OUTLINE);
    p(7, 16, 3, 6, "#d79a4e");
    ellipse(p, 8, 8, 8, 8, OUTLINE);
    ellipse(p, 8, 8, 7, 7, "#4a8fc4");
    p(4, 4, 5, 4, "#6dad5c");
    p(6, 8, 3, 4, "#6dad5c");
    p(11, 6, 3, 5, "#6dad5c");
    p(4, 3, 2, 1, "#ffffff");
  });

/** An arched window onto the night sky or a sunny field. */
export const windowPane = (w: number, h: number, dark: boolean, rand: Random) =>
  sprite(w, h, (p) => {
    const r = w / 2;
    const inside = (x: number, y: number, pad: number) =>
      y > r ? x >= pad && x < w - pad && y < h - pad : (x + 0.5 - r) ** 2 + (y + 0.5 - r) ** 2 < (r - pad) ** 2;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (!inside(x, y, 0)) continue;
        let c = OUTLINE;
        if (inside(x, y, 1)) c = y + x < r * 1.2 ? WOOD.top : WOOD.front;
        if (inside(x, y, 4)) {
          const hill = y > h * (dark ? 0.78 : 0.75) - hash(x >> 2, 1) * 7;
          const high = y / h < (dark ? 0.4 : 0.5);
          c = dark ? (hill ? "#152238" : high ? "#233a78" : "#35549a") : hill ? "#5d9f5a" : high ? "#8fd3f2" : "#c5ecf5";
        }
        p(x, y, 1, 1, c);
      }
    if (dark) {
      ellipse(p, w * 0.64, h * 0.27, 4, 4, "#fff6cf");
      for (let i = 0; i < 7; i++) p(rand.int(6, w - 7), rand.int(8, Math.floor(h * 0.6)), 1, 1, "#ffffff");
    } else {
      p(w * 0.3, h * 0.36, 10, 3, "#ffffff");
      p(w * 0.3 + 2, h * 0.36 - 2, 5, 2, "#ffffff");
    }
    p(r - 1, 4, 2, h - 8, WOOD.mid);
    for (const y of [h * 0.42, h * 0.7]) p(4, y, w - 8, 2, WOOD.mid);
    p(0, h - 3, w, 3, WOOD.top);
    p(0, h - 1, w, 1, OUTLINE);
  });

export const banner = (c: string) =>
  sprite(15, 30, (p) => {
    p(0, 0, 15, 2, "#d79a4e");
    for (let y = 2; y < 30; y++) {
      // A swallowtail: the middle is cut away towards the bottom.
      const cut = Math.max(0, y - 23);
      const w = cut ? 6 - cut : 13;
      if (w <= 0) continue;
      for (const x of cut ? [1, 8 + cut] : [1]) {
        p(x, y, w, 1, OUTLINE);
        p(x + (x === 1 ? 1 : 0), y, w - (cut ? 1 : 2), 1, c);
      }
    }
    p(5, 8, 5, 7, "#ffe45c");
    p(7, 9, 1, 5, c);
    p(4, 17, 7, 1, "#ffe45c");
  });
