/**
 * Classroom colours (docs/DESIGN.md "Classroom palette"): eight base swatches,
 * or any custom colour stored as a "#rrggbb" hex string.
 */
export const CLASSROOM_COLORS = {
  yellow: "#FFE45C",
  pink: "#FF94C2",
  blue: "#8EC5FF",
  mint: "#9FE8C8",
  orange: "#FFB070",
  lavender: "#C6A8FF",
  coral: "#FF9F8A",
  sage: "#B5CF84",
} as const;

export type PaletteColor = keyof typeof CLASSROOM_COLORS;

/** A palette name ("mint") or a custom hex ("#3a7bd5"). */
export type ClassroomColor = PaletteColor | `#${string}`;

export const CLASSROOM_COLOR_NAMES = Object.keys(CLASSROOM_COLORS) as [PaletteColor, ...PaletteColor[]];

/** Accent outside any classroom (home, settings). */
export const DEFAULT_ACCENT: PaletteColor = "yellow";

const HEX = /^#[0-9a-f]{6}$/i;

export function isPaletteColor(value: string): value is PaletteColor {
  return value in CLASSROOM_COLORS;
}

export function isHexColor(value: string): value is `#${string}` {
  return HEX.test(value);
}

export function isClassroomColor(value: string): value is ClassroomColor {
  return isPaletteColor(value) || isHexColor(value);
}

/** Normalises a classroom colour for storage: palette names as-is, hex lowercased. */
export function normalizeColor(value: string): ClassroomColor | null {
  const v = value.trim();
  if (isPaletteColor(v)) return v;
  if (isHexColor(v)) return v.toLowerCase() as `#${string}`;
  return null;
}

export function colorHex(color: string): string {
  if (isPaletteColor(color)) return CLASSROOM_COLORS[color];
  if (isHexColor(color)) return color;
  return CLASSROOM_COLORS[DEFAULT_ACCENT];
}

export function colorLabel(color: string): string {
  if (isPaletteColor(color)) return color.charAt(0).toUpperCase() + color.slice(1);
  return `Custom ${color.toUpperCase()}`;
}

/** Relative luminance (WCAG) of a hex colour, 0–1. */
export function luminance(hex: string): number {
  const n = parseInt(colorHex(hex).slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** True when text on this colour should be light rather than dark ink. */
export function needsLightInk(color: string): boolean {
  return luminance(color) < 0.28;
}
