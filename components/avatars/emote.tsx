import { Rects } from "@/components/library/pixel-art";
import { EMOTE_H, EMOTE_W, emoteSprite, type EmoteName } from "@/lib/library/emote";
import { cn } from "@/lib/utils";

/** A pixel speech-bubble emote. `label` says what it means; leave it out when nearby text already does. */
export function Emote({ name, size = 38, label, className }: { name: EmoteName; size?: number; label?: string; className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${EMOTE_W} ${EMOTE_H}`}
      width={size}
      height={(size * EMOTE_H) / EMOTE_W}
      shapeRendering="crispEdges"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-emote={name}
      className={cn("shrink-0", className)}
    >
      <Rects rects={emoteSprite(name)} />
    </svg>
  );
}
