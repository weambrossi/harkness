/** Black line doodles for the setup cards (docs/DESIGN.md "Setup cards"). Decorative only. */
const line = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.4,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

/** A chalkboard on an easel. */
export function BoardDoodle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 84 72" width={84} height={72} className={className} {...line}>
      <path d="M7 9 C28 7 55 8.500 77 7 C78 20 76.500 34 78 48 C55 49.500 30 47.500 7 49.500 C6 36 8 22 6 8" />
      <path d="M26 50 L18 69 M58 50 L66 69 M42 50 L42 62" />
      <path d="M18 35 L25 18 L32 35 M20.500 29 L29.500 29" />
      <path d="M41 18 C49 16 49 25 41 26 C51 25 51 36 41 35 Z" />
      <path d="M68 20 C60 15 56 23 57 28 C58 35 64 37 69 32" />
    </svg>
  );
}

/** An open book with a pencil. */
export function BookDoodle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 92 72" width={92} height={72} className={className} {...line}>
      <path d="M40 24 C30 16 17 16 6 20 C7 34 5 48 6 61 C18 57 30 58 40 66 C50 58 62 57 74 61 C75 48 73 34 74 20 C63 16 50 16 40 24 Z" />
      <path d="M40 24 C41 38 39 52 40 65" />
      <path d="M14 30 C20 28 26 29 32 32 M14 40 C20 38 26 39 32 42 M14 50 C20 48 26 49 32 52 M48 42 C53 39 57 38 61 38" />
      <path d="M55 33 L58 25 L80 3 L87 10 L64 31 Z M58 25 L64 31 M75 8 L82 15" fill="var(--doodle-fill, none)" />
    </svg>
  );
}
