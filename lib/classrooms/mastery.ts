import type { Rating } from "@/lib/scoring/strength";

/** How the concept road names each concept strength (docs/DESIGN.md "Concept road"). */
export const MASTERY_LABEL: Record<Rating | "untaught", string> = {
  untaught: "Not taught",
  weak: "Needs work",
  okay: "Keep practicing",
  strong: "Mastered",
};
