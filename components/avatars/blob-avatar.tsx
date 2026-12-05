import type { AvatarState, BlobVariant } from "@/lib/students/types";
import { cn } from "@/lib/utils";

/**
 * Flat geometric Blob avatar with separate body, eye, mouth, and arm layers
 * (docs/DESIGN.md "Students (avatars)"). States swap the face and arm parts.
 *
 * Blob fill colours are an interim choice (open question #15): distinct hues
 * kept away from the classroom palette, since classroom colour never appears on
 * students.
 */
export const BLOB_FILLS: Record<BlobVariant, string> = {
  round: "#5FA8A0",
  tall: "#D98260",
  wide: "#7C8CD6",
  drop: "#A3A85A",
  square: "#B07AA8",
  bean: "#E0B04F",
};

const BODY: Record<BlobVariant, string> = {
  round: "M50 22 C74 22 88 40 88 64 C88 88 72 100 50 100 C28 100 12 88 12 64 C12 40 26 22 50 22 Z",
  tall: "M50 12 C68 12 78 30 78 56 C78 86 68 100 50 100 C32 100 22 86 22 56 C22 30 32 12 50 12 Z",
  wide: "M50 34 C80 34 94 50 94 70 C94 90 78 100 50 100 C22 100 6 90 6 70 C6 50 20 34 50 34 Z",
  drop: "M50 14 C58 30 86 46 86 70 C86 90 70 100 50 100 C30 100 14 90 14 70 C14 46 42 30 50 14 Z",
  square: "M26 28 L74 28 C82 28 86 32 86 40 L86 92 C86 97 83 100 78 100 L22 100 C17 100 14 97 14 92 L14 40 C14 32 18 28 26 28 Z",
  bean: "M40 20 C62 14 86 30 84 58 C82 84 70 100 46 100 C24 100 12 86 16 62 C18 46 24 24 40 20 Z",
};

/** Vertical centre of the face per body shape. */
const FACE_Y: Record<BlobVariant, number> = { round: 60, tall: 52, wide: 66, drop: 66, square: 60, bean: 58 };

const INK = "#1B2233";

function Face({ state, y }: { state: AvatarState; y: number }) {
  const ey = y - 6;
  const my = y + 8;
  switch (state) {
    case "thinking":
      return (
        <g className="blob-face">
          <circle cx="40" cy={ey - 2} r="3.2" fill={INK} />
          <circle cx="58" cy={ey - 2} r="3.2" fill={INK} />
          <path d={`M44 ${my} L54 ${my - 1}`} stroke={INK} strokeWidth="2.6" strokeLinecap="round" fill="none" />
        </g>
      );
    case "raised":
      return (
        <g className="blob-face">
          <circle cx="40" cy={ey} r="4" fill={INK} />
          <circle cx="60" cy={ey} r="4" fill={INK} />
          <path d={`M42 ${my - 2} Q50 ${my + 7} 58 ${my - 2} Z`} fill={INK} />
        </g>
      );
    case "confused":
      return (
        <g className="blob-face">
          {/* one brow raised high, one level: puzzled, not angry */}
          <path d={`M35 ${ey - 8} Q40 ${ey - 13} 45 ${ey - 10}`} stroke={INK} strokeWidth="2.4" strokeLinecap="round" fill="none" />
          <path d={`M55 ${ey - 7} L65 ${ey - 7}`} stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="40" cy={ey} r="3.4" fill={INK} />
          <circle cx="60" cy={ey} r="3.4" fill={INK} />
          <path
            d={`M41 ${my} Q45 ${my - 3} 49 ${my} T57 ${my} T61 ${my - 1}`}
            stroke={INK}
            strokeWidth="2.4"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      );
    case "happy":
      return (
        <g className="blob-face">
          <path d={`M35 ${ey + 1} Q40 ${ey - 5} 45 ${ey + 1}`} stroke={INK} strokeWidth="2.8" strokeLinecap="round" fill="none" />
          <path d={`M55 ${ey + 1} Q60 ${ey - 5} 65 ${ey + 1}`} stroke={INK} strokeWidth="2.8" strokeLinecap="round" fill="none" />
          <path d={`M39 ${my - 3} Q50 ${my + 9} 61 ${my - 3} Z`} fill={INK} />
        </g>
      );
    default:
      return (
        <g className="blob-face">
          <circle cx="40" cy={ey} r="3.4" fill={INK} />
          <circle cx="60" cy={ey} r="3.4" fill={INK} />
          <path d={`M44 ${my} Q50 ${my + 4} 56 ${my}`} stroke={INK} strokeWidth="2.6" strokeLinecap="round" fill="none" />
        </g>
      );
  }
}

export function BlobAvatar({
  variant,
  state = "idle",
  size = 72,
  bobOffset = 0,
  className,
  title,
}: {
  variant: BlobVariant;
  state?: AvatarState;
  size?: number;
  /** Seconds; offsets the idle bob so students don't move in sync. */
  bobOffset?: number;
  className?: string;
  title?: string;
}) {
  const fill = BLOB_FILLS[variant];
  const y = FACE_Y[variant];
  const raised = state === "raised";

  return (
    <svg
      viewBox="0 0 100 110"
      width={size}
      height={size * 1.1}
      role="img"
      aria-label={title}
      data-state={state}
      className={cn("blob overflow-visible", className)}
      style={{ "--bob-delay": `${-bobOffset}s` } as React.CSSProperties}
    >
      {title && <title>{title}</title>}
      <g className={cn("blob-body", state === "happy" && "blob-squash")}>
        {/* left arm (always down) */}
        <rect x="4" y={y + 4} width="14" height="9" rx="4.5" fill={fill} transform={`rotate(28 11 ${y + 8})`} />
        {/* right arm: down, or raised and waving */}
        <g className={cn(raised && "blob-arm-raised")} style={{ transformOrigin: `82px ${y + 2}px` }}>
          {raised ? (
            <g>
              <rect x="80" y={y - 40} width="10" height="44" rx="5" fill={fill} />
              <circle cx="85" cy={y - 42} r="7" fill={fill} />
            </g>
          ) : (
            <rect x="82" y={y + 4} width="14" height="9" rx="4.5" fill={fill} transform={`rotate(-28 89 ${y + 8})`} />
          )}
        </g>
        <path d={BODY[variant]} fill={fill} />
        <ellipse cx="34" cy={y - 14} rx="7" ry="4" fill="#fff" opacity="0.18" />
        <Face state={state} y={y} />
      </g>
    </svg>
  );
}
