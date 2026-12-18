import { cn } from "@/lib/utils";

/**
 * A hand-drawn checkbox, ticked with a fat marker (docs/DESIGN.md "Marker check").
 * Draws in currentColor: black ink on colour cards, chalk-white on dark panels.
 * Decorative: say the state in text next to it.
 */
export function MarkerCheck({ checked, size = 32, className }: { checked: boolean; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden className={cn("shrink-0 overflow-visible", className)}>
      <path
        d="M6 9.4 C14 8 24 8.8 32.4 8.1 C33.4 15 32.5 24 33.2 33 C24 34 15 33 6.9 33.8 C6 25 7 17 5.7 8.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {checked && (
        <path
          className="marker-tick"
          d="M8.6 19.4 C9.9 17.3 12.6 17.5 14 19.3 C15.4 21.1 16.5 22.9 17.5 24.7 C21.7 16.2 28.2 7.8 36.2 1.6 C37.9 0.4 39.8 2.2 38.6 3.9 C31.4 11.6 25 20.6 20.9 30.2 C20 32.4 16.8 32.7 15.6 30.5 C13.7 27 11.6 24.2 9 22.1 C8.1 21.4 8 20.3 8.6 19.4 Z"
          fill="currentColor"
        />
      )}
    </svg>
  );
}
