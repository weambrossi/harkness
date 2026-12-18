import { Rects } from "@/components/library/pixel-art";
import { blobSprite, type BlobFace } from "@/lib/library/blob";
import type { AvatarState, BlobVariant } from "@/lib/students/types";
import { cn } from "@/lib/utils";

const FACE: Record<AvatarState, BlobFace> = {
  idle: "idle",
  thinking: "thinking",
  raised: "raised",
  confused: "confused",
  happy: "happy",
};

/**
 * Pixel-art Blob avatar (docs/DESIGN.md "Students (avatars)"), the same sprite that
 * walks round the library. States swap the face; a raised arm is its own layer so it can wave.
 */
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
  const { body, arm } = blobSprite(variant, { face: FACE[state], arm: state === "raised" ? 1 : 0 });
  return (
    <svg
      viewBox="2.5 5.5 25 27.5"
      width={size}
      height={size * 1.1}
      role="img"
      aria-label={title}
      data-state={state}
      shapeRendering="crispEdges"
      className={cn("blob overflow-visible", className)}
      style={{ "--bob-delay": `${-bobOffset}s` } as React.CSSProperties}
    >
      {title && <title>{title}</title>}
      <g className={cn("blob-body", state === "happy" && "blob-squash")}>
        {arm.length > 0 && (
          <g className="blob-arm-raised">
            <Rects rects={arm} />
          </g>
        )}
        <Rects rects={body} />
      </g>
    </svg>
  );
}
