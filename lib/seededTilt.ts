export const MAX_TILT_DEG = 1.5;

/** FNV-1a 32-bit hash: small, fast, deterministic. */
function hash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A sticky note's tilt in degrees, in [-1.5, 1.5], always the same for the same ID. */
export function seededTilt(id: string): number {
  const unit = hash(id) / 0xffffffff; // 0..1
  const deg = (unit * 2 - 1) * MAX_TILT_DEG;
  return Math.round(deg * 100) / 100;
}
