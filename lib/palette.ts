/** The fixed classroom palette (docs/DESIGN.md "Classroom palette"). No custom colours. */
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

export type ClassroomColor = keyof typeof CLASSROOM_COLORS;

export const CLASSROOM_COLOR_NAMES = Object.keys(CLASSROOM_COLORS) as [
  ClassroomColor,
  ...ClassroomColor[],
];

/** Accent outside any classroom (home, settings). */
export const DEFAULT_ACCENT: ClassroomColor = "yellow";

export function isClassroomColor(value: string): value is ClassroomColor {
  return value in CLASSROOM_COLORS;
}

export function colorHex(color: ClassroomColor): string {
  return CLASSROOM_COLORS[color];
}

export function colorLabel(color: ClassroomColor): string {
  return color.charAt(0).toUpperCase() + color.slice(1);
}
