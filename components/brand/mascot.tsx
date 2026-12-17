import Image from "next/image";
import { cn } from "@/lib/utils";

/** The Harkness mascot: a little TV on a yellow tile. Still; wiggles when hovered. */
export function Mascot({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <Image
      src="/brand/mascot.png"
      alt=""
      width={size}
      height={size}
      priority
      className={cn("mascot shrink-0 rounded-[28%] select-none", className)}
      draggable={false}
    />
  );
}
