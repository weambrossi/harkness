import type { AvatarSpec, AvatarState } from "@/lib/students/types";
import { BlobAvatar } from "./blob-avatar";
import { cn } from "@/lib/utils";

/** Reaction bubble for styles without per-state art (photos): … / ? / ✓. */
const BUBBLE: Partial<Record<AvatarState, string>> = { thinking: "…", confused: "?", happy: "✓" };

export function avatarSrc(path: string) {
  return `/api/avatars/${encodeURIComponent(path.split("/").pop() ?? "")}`;
}

/**
 * Any student avatar in any of the five states. Blob swaps face/arm parts;
 * photos use the fallback (idle image + ✋ badge + reaction bubble).
 */
export function Avatar({
  avatar,
  state = "idle",
  size = 72,
  name,
  bobOffset = 0,
  showBadge = true,
  showBubble = true,
  className,
}: {
  avatar: AvatarSpec;
  state?: AvatarState;
  size?: number;
  name: string;
  bobOffset?: number;
  showBadge?: boolean;
  /** Off where an emote already shows the reaction. */
  showBubble?: boolean;
  className?: string;
}) {
  const raised = state === "raised";
  const bubble = showBubble && avatar.style === "photo" ? BUBBLE[state] : undefined;

  return (
    <div className={cn("relative inline-block", className)} style={{ width: size, height: size * 1.1 }}>
      {avatar.style === "blob" ? (
        <BlobAvatar variant={avatar.variant} state={state} size={size} bobOffset={bobOffset} title={name} />
      ) : (
        <div className="flex h-full w-full items-end justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- local uploaded avatar */}
          <img
            src={avatarSrc(avatar.path)}
            alt={name}
            width={size}
            height={size}
            className="aspect-square border border-line object-cover"
            style={{ width: size * 0.92, height: size * 0.92 }}
          />
        </div>
      )}

      {raised && showBadge && (
        <span
          aria-label="Hand raised"
          className={cn(
            "anim-pop absolute top-0 flex h-6 w-6 items-center justify-center pixel-pop bg-panel text-[13px]",
            // Blobs raise their right arm, so the badge sits on the other side.
            avatar.style === "blob" ? "-left-1" : "-right-1",
          )}
        >
          ✋
        </span>
      )}
      {bubble && (
        <span
          aria-hidden
          className="anim-pop absolute -right-1 top-0 flex h-6 min-w-6 items-center justify-center pixel-pop bg-panel px-1.5 text-small font-semibold text-ink"
        >
          {bubble}
        </span>
      )}
    </div>
  );
}
