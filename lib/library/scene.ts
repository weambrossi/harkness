import type { BlobVariant } from "@/lib/students/types";
import { BLOB_EXTRAS, BLOB_FEET, BLOB_H, BLOB_VARIANTS, BLOB_W, blobSprite, type BlobExtra, type BlobPose } from "./blob";
import {
  banner,
  BOOKS,
  bookStack,
  bookTexture,
  globe,
  lamp,
  makeCanvas,
  openBook,
  painter,
  plant,
  RUGS,
  stool,
  windowPane,
  WOOD,
  type RugColors,
  type Sprite,
} from "./furniture";
import { hash, mix, OUTLINE, seededRandom } from "./pixels";

/**
 * The isometric library behind the app. Everything is measured in art pixels;
 * the canvas is scaled up by CSS. World axes x and y run along the floorboards:
 * +x goes down-right on screen, +y goes down-left.
 */
export type SceneOptions = {
  width: number;
  height: number;
  dark: boolean;
  /** Centres of the concept road's stops (the last is the flag). The road's carpet joins them. */
  road?: { x: number; y: number }[];
  /** Floor and furniture only: no walls, nobody else about. */
  quiet?: boolean;
  /** A page covering the middle of the room: furniture and students keep to either side. */
  page?: { left: number; right: number };
};

type Dir = NonNullable<BlobPose["dir"]>;
type Prop = { z: number; top: number; bottom: number; draw: (g: CanvasRenderingContext2D) => void };
type Seat = { x: number; y: number; z: number; dir: Dir; exitX: number; exitY: number; taken: boolean };
type Spot = { x: number; y: number };
type Light = { x: number; y: number; r: number; color: "lamp" | "moon"; flicker: number };
type Plan = { kind: "sit"; seat: Seat } | { kind: "browse" } | { kind: "stand" };
type Student = {
  x: number;
  y: number;
  variant: BlobVariant;
  extra: BlobExtra;
  dir: Dir;
  book?: string;
  offset: number;
  speed: number;
  wait: number;
  path: Spot[];
  plan?: Plan;
  seat?: Seat;
  found?: string;
  doing: "walk" | "sit" | "browse" | "stand";
  say?: "hm" | "wow" | "heart";
};

const CELL = 6;
const BUBBLES = {
  hm: [".##.", "#..#", "..#.", "....", "..#."],
  wow: [".##.", ".##.", ".##.", "....", ".##."],
  heart: ["#.#.", "####", "####", ".##.", "...."],
  zzz: ["####", "..#.", ".#..", "####", "...."],
};
/** The first stop sits this far below the foot of the wall. */
const WALL_GAP = 72;

const poses = new Map<string, Sprite>();
function studentSprite(variant: BlobVariant, pose: BlobPose): Sprite {
  const key = [variant, pose.dir, pose.step, pose.face, pose.book, pose.extra].join();
  let s = poses.get(key);
  if (!s) {
    s = makeCanvas(BLOB_W, BLOB_H);
    const p = painter(s.getContext("2d")!);
    for (const r of blobSprite(variant, pose).body) p(r.x, r.y, r.w, r.h, r.c);
    poses.set(key, s);
  }
  return s;
}

const glows = new Map<string, Sprite>();
function glow(color: Light["color"], r: number): Sprite {
  const key = color + r;
  let s = glows.get(key);
  if (!s) {
    s = makeCanvas(r * 2, r * 2);
    const g = s.getContext("2d")!;
    const fade = g.createRadialGradient(r, r, 0, r, r, r);
    const rgb = color === "lamp" ? "255,190,105" : "120,150,235";
    for (const [at, a] of [[0, 0.95], [0.22, 0.86], [0.42, 0.6], [0.62, 0.34], [0.82, 0.13], [1, 0]]) fade.addColorStop(at, `rgba(${rgb},${a})`);
    g.fillStyle = fade;
    g.fillRect(0, 0, r * 2, r * 2);
    glows.set(key, s);
  }
  return s;
}

/** #rrggbb to the little-endian ABGR word canvas pixels use. */
const word = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
};

export function createLibraryScene({ width: W, height: H, dark, road, page, quiet }: SceneOptions) {
  const rand = seededRandom(11);
  const cx = Math.round(W / 2);
  const small = W < 260;
  const background = makeCanvas(W, H);
  const bg = background.getContext("2d")!;
  const mask = makeCanvas(W, H);
  const props: Prop[] = [];
  const lights: Light[] = [];
  const seats: Seat[] = [];
  const shelfSpots: Spot[] = [];
  const students: Student[] = [];
  const motes = dark ? [] : Array.from({ length: 40 }, () => [rand.next() * W, rand.next() * H, rand.next() * 9]);

  /* ── Where students can walk ── */
  const gw = Math.ceil(W / CELL);
  const gh = Math.ceil(H / CELL);
  const blocked = new Uint8Array(gw * gh);
  const block = (x: number, y: number, w: number, h: number) => {
    for (let j = Math.max(0, Math.floor(y / CELL)); j < Math.min(gh, (y + h) / CELL); j++)
      for (let i = Math.max(0, Math.floor(x / CELL)); i < Math.min(gw, (x + w) / CELL); i++) blocked[j * gw + i] = 1;
  };

  /* ── Projection ── */
  const cornerX = Math.round(W * (small ? 0.8 : 0.7));
  const cornerY = quiet ? -W : road?.length ? Math.round(road[0].y - WALL_GAP - Math.abs(cx - cornerX) / 2) : 66;
  const wallFoot = (x: number) => cornerY + Math.abs(x - cornerX) / 2;
  const toScreen = (x: number, y: number, z = 0): [number, number] => [cornerX + x - y, cornerY + (x + y) / 2 - z];
  const toWorld = (sx: number, sy: number): [number, number] => {
    const a = sx - cornerX;
    const b = 2 * (sy - cornerY);
    return [(a + b) / 2, (b - a) / 2];
  };

  const place = (s: Sprite, x: number, y: number, z = y) => {
    const left = Math.round(x - s.width / 2);
    const top = Math.round(y - s.height);
    props.push({ z, top, bottom: top + s.height, draw: (g) => g.drawImage(s, left, top) });
  };
  const light = (x: number, y: number, r: number, color: Light["color"] = "lamp") =>
    lights.push({ x, y, r, color, flicker: color === "lamp" ? rand.next() * 9 : -1 });

  /* ── Room ── */
  function drawRoom() {
    const image = bg.createImageData(W, H);
    const px = new Uint32Array(image.data.buffer);
    const boards = ["#c98a54", "#bf7f4b", "#d1935c", "#c48550"].map(word);
    const seam = word("#965a37");
    const joint = word("#8f5635");
    const sheen = word("#dba069");
    const bricks = Array.from({ length: 16 }, (_, i) => mix("#4b8d94", "#376f7d", i / 15));
    const brickL = bricks.map(word);
    const brickR = bricks.map((c) => word(mix(c, "#1f3f55", 0.25)));
    const [mortarL, mortarR] = [word("#356f7a"), word("#2c5c69")];
    const [outline, top, front, mid, side] = [OUTLINE, WOOD.top, WOOD.front, WOOD.mid, WOOD.side].map(word);

    for (let sx = 0; sx < W; sx++) {
      const foot = wallFoot(sx);
      const u = Math.abs(sx - cornerX);
      const right = sx > cornerX;
      for (let sy = 0; sy < H; sy++) {
        let c: number;
        if (sy >= foot) {
          const [wx, wy] = toWorld(sx + 0.5, sy);
          const row = Math.floor(wy / 11);
          const along = wx + hash(row, 3) * 60;
          const board = Math.floor(along / 58);
          const ny = wy - row * 11;
          c = ny < 1 ? seam : along - board * 58 < 1 ? joint : ny < 2 ? sheen : boards[Math.floor(hash(row, board) * 4)];
        } else {
          const v = foot - sy;
          if (v < 14) c = v < 2 ? outline : v > 12 ? top : u % 9 < 1 ? side : right ? front : mid;
          else {
            const row = Math.floor(v / 9);
            const along = u + (row % 2) * 9;
            c =
              v % 9 < 1 || along % 18 < 1
                ? right ? mortarR : mortarL
                : (right ? brickR : brickL)[Math.floor(hash(Math.floor(along / 18), row) * 16)];
          }
          // A beam in the corner and a picture rail round the room.
          if (u < 2 || Math.abs(v - 84) < 3) c = v - 84 > 1 ? top : front;
        }
        px[sy * W + sx] = c;
      }
    }
    bg.putImageData(image, 0, 0);
    for (let i = 0; i < gw; i++) block(i * CELL, 0, CELL, wallFoot(i * CELL) + 4);
  }

  /** Hangs a flat sprite on a wall, sheared to match it. side 1 is the right wall. */
  function hang(s: Sprite, u: number, v: number, side: 1 | -1) {
    for (let i = 0; i < s.width; i++) {
      const uu = side > 0 ? u + i : u + s.width - i;
      bg.drawImage(s, i, 0, 1, s.height, Math.round(cornerX + side * uu), Math.round(cornerY + uu / 2 - v - s.height), 1, s.height);
    }
  }

  function rug(x: number, y: number, dx: number, dy: number, [field, border, edge]: RugColors) {
    const p = painter(bg);
    const [fx, fy] = toScreen(x, y);
    for (let sy = 0; sy < (dx + dy) / 2; sy++)
      for (let sx = -dy; sx < dx; sx++) {
        const px = (sx + 0.5 + 2 * sy) / 2;
        const py = (2 * sy - sx - 0.5) / 2;
        if (px < 0 || py < 0 || px >= dx || py >= dy) continue;
        const rim = Math.min(px, py, dx - px, dy - py);
        const diamond = Math.abs((px % 14) - 7) + Math.abs((py % 14) - 7);
        p(fx + sx, fy + sy, 1, 1, rim < 1 ? edge : rim < 3 ? border : rim < 4.5 ? edge : diamond < 3 ? border : field);
      }
  }

  /** A solid block. `left` and `right` colour the two visible sides by (along, up); `top` by world offset. */
  function box(
    x: number, y: number, z: number, dx: number, dy: number, dz: number,
    paint: { top: (a: number, b: number) => string; left: (u: number, v: number) => string; right: (u: number, v: number) => string },
    depth?: number,
  ) {
    const [fx, fy] = toScreen(x + dx, y + dy, z);
    const w = dx + dy;
    const h = Math.ceil(w / 2) + dz + 2;
    const c = makeCanvas(w, h);
    const p = painter(c.getContext("2d")!);
    const base = h - 1;
    for (let u = 0; u < dx; u++) for (let v = 0; v < dz; v++) p(u, base - Math.floor((dx - u) / 2) - v, 1, 1, paint.left(u, v));
    for (let u = 0; u < dy; u++) for (let v = 0; v < dz; v++) p(dx + u, base - Math.floor(u / 2) - v, 1, 1, paint.right(u, v));
    for (let sy = 0; sy <= w / 2; sy++)
      for (let sx = 0; sx < w; sx++) {
        const a = sx - dx + 0.5;
        const b = 2 * (sy - w / 2);
        const px = dx + (a + b) / 2;
        const py = dy + (b - a) / 2;
        if (px >= 0 && py >= 0 && px < dx && py < dy) p(sx, base - dz - Math.floor(w / 2) + sy, 1, 1, paint.top(px, py));
      }
    const left = Math.round(fx - dx);
    const top = Math.round(fy) - h + 1;
    props.push({ z: depth ?? fy - w / 4 + z / 99, top, bottom: top + h, draw: (g) => g.drawImage(c, left, top) });
    for (let i = 0; i < dx + 4; i += 3)
      for (let j = 0; j < dy + 4; j += 3) {
        const [sx, sy] = toScreen(x + i, y + j);
        block(sx, sy, 1, 1);
      }
  }

  const wood = {
    top: (a: number, b: number) => (a < 1 || b < 1 ? WOOD.light : b % 6 < 1 ? WOOD.mid : WOOD.top),
    left: (_: number, v: number) => (v < 1 ? OUTLINE : WOOD.front),
    right: (_: number, v: number) => (v < 1 ? OUTLINE : WOOD.side),
  };

  /** A bookcase, built from square segments so students sort correctly in front and behind. */
  function bookcase(x: number, y: number, length: number, along: "x" | "y", height: number) {
    const seg = 14;
    const books = bookTexture(length, height, rand);
    const plain = (u: number, v: number) => (u < 1 || u > seg - 2 ? OUTLINE : v < 2 ? WOOD.deep : WOOD.side);
    const at = (u: number, v: number) => books[v][Math.max(0, Math.min(length - 1, u))];
    for (let o = 0; o < length; o += seg) {
      const isY = along === "y";
      box(x + (isY ? 0 : o), y + (isY ? o : 0), 0, seg, seg, height, {
        top: (a, b) => ((isY ? a : b) > seg - 2 ? WOOD.top : WOOD.mid),
        left: isY ? plain : (u, v) => at(o + u, v),
        right: isY ? (u, v) => at(length - seg - o + u, v) : plain,
      });
    }
    for (let i = 14; i < length - 6; i += 20) {
      const [sx, sy] = along === "y" ? toScreen(x + seg + 9, y + i) : toScreen(x + i, y + seg + 9);
      shelfSpots.push({ x: sx, y: sy });
    }
  }

  const art = { lamp: lamp(), book: openBook(), stool: stool(), plant: plant(), globe: globe() };

  function studyTable(x: number, y: number, dx: number, dy: number) {
    for (const [a, b] of [[2, 2], [dx - 5, 2], [2, dy - 5], [dx - 5, dy - 5]]) box(x + a, y + b, 0, 3, 3, 11, wood);
    const [mx, my] = toScreen(x + dx / 2, y + dy / 2, 15);
    const z = my + 16;
    box(x, y, 11, dx, dy, 4, wood, z);
    const second = rand.next() < 0.5 ? art.book : bookStack(rand.pick(BOOKS), rand.pick(BOOKS));
    place(art.book, mx - 12, my + 3, z + 0.1);
    place(second, mx + 13, my + 4, z + 0.1);
    place(art.lamp, mx, my + 2, z + 0.2);
    light(mx, my - 4, 62);
    const around: [number, number, Dir][] = [[dx / 2, -8, "left"], [-8, dy / 2, "right"], [dx + 9, dy / 2, "left"], [dx / 2, dy + 9, "right"]];
    for (const [a, b, dir] of around) {
      const [sx, sy] = toScreen(x + a, y + b);
      place(art.stool, sx, sy + 5, sy);
      seats.push({ x: sx, y: sy - 4, z: sy + 0.5, dir, exitX: sx + (dir === "left" ? 8 : -8), exitY: sy + 10, taken: false });
    }
  }

  /** One corner of the library, centred on a screen point. `side` -1 faces right, 1 faces left. */
  function nook(sx: number, sy: number, side: 1 | -1, kind: "table" | "shelf", colors: RugColors | null, height = 41) {
    const [a, b] = toWorld(sx, sy).map(Math.round);
    if (colors) rug(a - 12, b - 12, side < 0 ? 52 : 60, side < 0 ? 60 : 52, colors);
    if (kind === "table") studyTable(a, b, side < 0 ? 26 : 38, side < 0 ? 38 : 26);
    else if (side < 0) bookcase(a, b - 10, 56, "y", height);
    else bookcase(a - 10, b, 56, "x", height);
  }

  function furnish() {
    if (W - cornerX > 60) {
      hang(windowPane(34, 56, dark, rand), 14, 22, 1);
      hang(banner("#7a4a9c"), 58, 36, 1);
      if (dark) light(cornerX + 31, cornerY - 26, 50, "moon");
      if (W - cornerX > 100) hang(windowPane(34, 56, dark, rand), 84, 22, 1);
    }
    for (let u = cornerX - 30, i = 0; u > 30; u -= 70, i++) hang(banner(["#b5483c", "#4a6cae", "#5d8f55"][i % 3]), u, 34, -1);
    if (!small) {
      for (let k = 0; k < 3; k++) bookcase(3, 24 + k * 88, 70, "y", 65);
      if (W - cornerX > 60) bookcase(44, 3, 70, "x", 53);
    }

    const clear = (x: number, y: number, gap: number) => y > wallFoot(x) + gap && y < H + 20;
    if (road?.length) {
      // The carpet follows the floorboards, so every turn is a clean corner.
      for (let i = 0; i + 1 < road.length; i++) {
        const a = toWorld(road[i].x, road[i].y);
        const b = toWorld(road[i + 1].x, road[i + 1].y);
        rug(Math.min(a[0], b[0]) - 12, Math.min(a[1], b[1]) - 12, Math.abs(a[0] - b[0]) + 24, Math.abs(a[1] - b[1]) + 24, RUGS.red);
      }
      road.forEach(({ x, y }, i) => {
        block(x - 22, y - 14, 44, 28);
        // Keep students off the labels, which sit outside the bend (inside it on phones).
        if (i < road.length - 1) block(x < cx !== small ? x - 86 : x + 20, y - 9, 66, 18);
        light(x, y, 36);
      });
      if (small) return;
      const gap = road.length > 1 ? road[1].y - road[0].y : 44;
      const rows = Math.ceil((H - road[0].y) / (gap * 2)) + 1;
      for (let r = 0; r < rows; r++) {
        // The gap on each side is beside the stops on the other.
        const left = road[0].y + gap + r * gap * 2;
        const right = road[0].y + r * gap * 2;
        if (clear(cx - 110, left, 60)) nook(cx - 118, left - 8, -1, r % 2 ? "shelf" : "table", r % 2 ? RUGS.green : RUGS.blue);
        if (clear(cx + 120, right, 50)) nook(cx + 118, right - 8, 1, r % 2 ? "table" : "shelf", r % 2 ? RUGS.plum : RUGS.green);
        if (clear(cx - 80, left, 30)) place(r % 2 ? art.globe : art.plant, cx - 74, left + 30);
        if (clear(cx + 80, right, 30)) place(art.plant, cx + 78, right + 34);
        for (let c = 0, off = 196; off < cx + 40; off += 72, c++) {
          const table = c % 2 === 1 && r % 2 === 1;
          if (clear(cx - off, left, 40)) nook(cx - off, left + 36 - c * 6, -1, table ? "table" : "shelf", null, 53);
          if (clear(cx + off, right, 40)) nook(cx + off, right + 36 - c * 6, 1, table ? "table" : "shelf", null, 53);
        }
      }
      return;
    }

    // No road: fill the floor either side of the page.
    const left = page?.left ?? cx - 60;
    const right = page?.right ?? cx + 60;
    for (let r = 0, y = 150; y < H + 40; y += 88, r++)
      for (let c = 0, off = 22; off < left + 30; off += 78, c++) {
        const kind = (r + c) % 3 === 1 ? "table" : "shelf";
        const rugs = [RUGS.blue, RUGS.green, RUGS.plum][(r + c) % 3];
        if (clear(left - off, y, 40)) nook(left - off - 14, y + c * 10, -1, kind, kind === "table" ? rugs : null, 53);
        if (clear(right + off, y - 40, 40)) nook(right + off + 14, y - 40 + c * 10, 1, kind, kind === "table" ? rugs : null, 53);
      }
    if (quiet) light(cx, H * 0.42, 170);
    if (page) block(page.left - 4, 0, page.right - page.left + 8, H);
  }

  drawRoom();
  furnish();

  /* ── Students ── */
  const cellOf = ({ x, y }: Spot) => {
    const i = Math.max(0, Math.min(gw - 1, Math.floor(x / CELL)));
    const j = Math.max(0, Math.min(gh - 1, Math.floor(y / CELL)));
    return j * gw + i;
  };

  /** Shortest walk between two spots, round the furniture. Null when there's no way through. */
  function route(from: Spot, to: Spot): Spot[] | null {
    const start = cellOf(from);
    const end = cellOf(to);
    const prev = new Int32Array(gw * gh).fill(-1);
    const queue = [start];
    prev[start] = start;
    for (let h = 0; h < queue.length; h++) {
      const c = queue[h];
      if (c === end) break;
      const x = c % gw;
      const y = (c - x) / gw;
      for (const [i, j] of [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const nx = x + i;
        const ny = y + j;
        const n = ny * gw + nx;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh || prev[n] >= 0) continue;
        if (blocked[n] && n !== end && !blocked[c]) continue;
        if (i && j && (blocked[y * gw + nx] || blocked[ny * gw + x])) continue;
        prev[n] = c;
        queue.push(n);
      }
    }
    if (prev[end] < 0) return null;
    const path: Spot[] = [{ x: to.x, y: to.y }];
    for (let c = prev[end]; c !== start; c = prev[c]) path.unshift({ x: ((c % gw) + 0.5) * CELL, y: (Math.floor(c / gw) + 0.5) * CELL });
    return path;
  }

  function freeSpot(): Spot | null {
    for (let i = 0; i < 60; i++) {
      const spot = { x: rand.int(10, W - 10), y: rand.int(60, Math.max(60, H - 8)) };
      if (!blocked[cellOf(spot)]) return spot;
    }
    return null;
  }

  function sit(s: Student, seat: Seat) {
    seat.taken = true;
    Object.assign(s, { seat, doing: "sit", x: seat.x, y: seat.y, dir: seat.dir, book: undefined, path: [] });
  }

  function decide(s: Student) {
    if (s.seat) {
      s.seat.taken = false;
      s.x = s.seat.exitX;
      s.y = s.seat.exitY;
      s.seat = undefined;
    }
    s.doing = "walk";
    // With a page in the middle, stay on this side of it.
    const near = (spot: Spot) => !page || spot.x < cx === s.x < cx;
    const r = rand.next();
    const open = seats.filter((q) => !q.taken && near(q) && q.y > 0 && q.y < H && q.x > 0 && q.x < W);
    const shelves = shelfSpots.filter((q) => near(q) && q.y > 0 && q.y < H && q.x > 0 && q.x < W);
    let goal: Spot | null;
    if (r < 0.5 && open.length) {
      const seat = rand.pick(open);
      goal = { x: seat.exitX, y: seat.exitY };
      s.plan = { kind: "sit", seat };
    } else if (r < 0.85 && shelves.length) {
      goal = rand.pick(shelves);
      s.plan = { kind: "browse" };
    } else {
      goal = freeSpot();
      s.plan = { kind: "stand" };
    }
    const path = goal && near(goal) ? route(s, goal) : null;
    if (!path) {
      s.plan = undefined;
      s.wait = 30;
      return;
    }
    s.path = path;
    if (s.plan.kind === "sit") s.plan.seat.taken = true;
  }

  function step(s: Student) {
    if (s.wait > 0) {
      s.wait--;
      return;
    }
    const target = s.path[0];
    if (target) {
      const dx = target.x - s.x;
      const dy = target.y - s.y;
      const d = Math.hypot(dx, dy);
      if (d <= s.speed) {
        s.x = target.x;
        s.y = target.y;
        s.path.shift();
      } else {
        s.x += (dx / d) * s.speed;
        s.y += (dy / d) * s.speed;
        s.dir = Math.abs(dx) > Math.abs(dy) * 1.1 ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
      }
      return;
    }
    if (s.plan) {
      const plan = s.plan;
      s.plan = undefined;
      if (plan.kind === "sit") {
        sit(s, plan.seat);
        s.wait = rand.int(260, 700);
      } else if (plan.kind === "browse") {
        s.doing = "browse";
        s.dir = "up";
        s.wait = rand.int(50, 110);
        s.found = rand.next() < 0.7 ? rand.pick(BOOKS) : undefined;
      } else {
        s.doing = "stand";
        s.dir = rand.pick(["down", "left", "right"] as const);
        s.wait = rand.int(30, 90);
        s.say = rand.next() < 0.5 ? rand.pick(["hm", "wow", "heart"] as const) : undefined;
      }
      return;
    }
    if (s.doing === "browse") s.book = s.found;
    s.say = undefined;
    decide(s);
  }

  function admitStudents() {
    const margin = page ? (W - (page.right - page.left)) / W : 1;
    const count = small ? 6 : Math.min(26, Math.round(((W * H * margin) / 1e4) * 0.72));
    for (let i = 0; i < count; i++) {
      const spot = freeSpot();
      if (!spot) break;
      const s: Student = {
        ...spot,
        variant: BLOB_VARIANTS[i % BLOB_VARIANTS.length],
        extra: rand.pick(BLOB_EXTRAS),
        dir: "down",
        book: rand.next() < 0.35 ? rand.pick(BOOKS) : undefined,
        offset: rand.int(0, 400),
        speed: 0.55 + rand.next() * 0.35,
        wait: 0,
        path: [],
        doing: "stand",
      };
      students.push(s);
      // Open with a busy room: some students have already settled in.
      const open = seats.filter((q) => !q.taken && q.y > 0 && q.y < H && q.x > 0 && q.x < W);
      if (i % 5 < 2 && open.length) {
        sit(s, rand.pick(open));
        s.wait = rand.int(100, 700);
      }
    }
    for (let i = 0; i < 120; i++) students.forEach(step);
  }
  if (!quiet) admitStudents();

  function drawStudent(g: CanvasRenderingContext2D, s: Student, t: number) {
    const q = t + s.offset;
    const pose: BlobPose = { dir: s.dir, extra: s.extra };
    let lift = 0;
    if (s.doing === "sit") {
      pose.face = q % 160 < 24 ? "idle" : "read";
      lift = Math.floor(q / 14) % 2;
    } else {
      pose.book = s.book;
      if (s.path.length && !s.wait) pose.step = ([0, 1, 0, 2] as const)[Math.floor(q / 3) % 4];
      if (s.say === "heart") pose.face = "happy";
    }
    if (!pose.face && q % 70 < 3) pose.face = "blink";
    const x = Math.round(s.x - BLOB_W / 2);
    const y = Math.round(s.y - BLOB_FEET + lift);
    const p = painter(g);
    if (!s.seat) {
      p(x + 7, s.y - 1, 16, 3, "rgba(40,14,30,.32)");
      p(x + 9, s.y + 2, 12, 1, "rgba(40,14,30,.32)");
    }
    g.drawImage(studentSprite(s.variant, pose), x, y);
    const say = s.say ?? (s.doing !== "sit" ? undefined : s.offset % 5 === 0 && q % 220 < 60 ? "zzz" : q % 260 > 225 ? "wow" : undefined);
    if (say) {
      const by = y - 6;
      p(x + 18, by, 10, 10, OUTLINE);
      p(x + 19, by + 1, 8, 8, "#fff6e0");
      p(x + 19, by + 10, 3, 2, OUTLINE);
      p(x + 20, by + 9, 2, 2, "#fff6e0");
      BUBBLES[say].forEach((row, j) =>
        [...row].forEach((k, i) => k === "#" && p(x + 21 + i, by + 3 + j, 1, 1, say === "heart" ? "#d1503f" : "#3a2318")),
      );
    }
  }

  props.sort((a, b) => a.z - b.z);

  return {
    /** Moves every student one step. */
    tick: () => students.forEach(step),
    /** Draws rows `from` to `to`, the part that's on screen. */
    render(g: CanvasRenderingContext2D, t: number, from = 0, to = H) {
      const y0 = Math.max(0, Math.floor(from));
      const y1 = Math.min(H, Math.ceil(to));
      if (y1 <= y0) return;
      g.save();
      g.beginPath();
      g.rect(0, y0, W, y1 - y0);
      g.clip();
      g.drawImage(background, 0, y0, W, y1 - y0, 0, y0, W, y1 - y0);

      const actors: Prop[] = students.map((s) => ({
        z: s.seat?.z ?? s.y,
        top: s.y - 44,
        bottom: s.y + 4,
        draw: (c) => drawStudent(c, s, t),
      }));
      const visible = [...props, ...actors].filter((p) => p.bottom > y0 && p.top < y1);
      visible.sort((a, b) => a.z - b.z);
      for (const p of visible) p.draw(g);

      if (dark) {
        // Multiply by a dim violet room with warm pools of lamplight cut into it.
        const m = mask.getContext("2d")!;
        const lit = lights.filter((l) => l.y + l.r + 3 > y0 && l.y - l.r - 3 < y1);
        m.globalCompositeOperation = "source-over";
        m.globalAlpha = 1;
        m.fillStyle = "#7b6394";
        m.fillRect(0, y0, W, y1 - y0);
        m.globalCompositeOperation = "lighter";
        m.globalAlpha = 0.7;
        for (const l of lit) {
          const r = l.r + (l.flicker < 0 ? 0 : Math.floor((Math.sin(t * 0.35 + l.flicker) + Math.sin(t * 0.83 + l.flicker * 3)) * 1.4));
          m.drawImage(glow(l.color, l.r), l.x - r, l.y - r, r * 2, r * 2);
        }
        g.globalCompositeOperation = "multiply";
        g.drawImage(mask, 0, y0, W, y1 - y0, 0, y0, W, y1 - y0);
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.13;
        for (const l of lit) {
          if (l.color === "moon") continue;
          const r = Math.round(l.r / 2);
          g.drawImage(glow(l.color, l.r), l.x - r, l.y - r, r * 2, r * 2);
        }
      } else {
        g.globalCompositeOperation = "multiply";
        g.fillStyle = "#fff0dc";
        g.fillRect(0, y0, W, y1 - y0);
        g.globalCompositeOperation = "source-over";
        const p = painter(g);
        for (const [x, y, o] of motes) p(x + Math.sin(t * 0.02 + o) * 9, (y + t * 0.12) % H, 1, 1, "rgba(255,250,215,.75)");
      }
      g.restore();
    },
  };
}
export type LibraryScene = ReturnType<typeof createLibraryScene>;
