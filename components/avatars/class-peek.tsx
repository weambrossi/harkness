import type { AvatarSpec } from "@/lib/students/types";
import { Avatar } from "./avatar";

/** How many students fit along a card's edge. */
export const PEEK_MAX = 4;

/** A class peeking over the bottom edge of a card, cropped as if sitting behind it. Decorative. */
export function ClassPeek({ students }: { students: { id: string; avatar: AvatarSpec }[] }) {
  const n = students.length;
  const shown = students.slice(0, PEEK_MAX);
  const size = n === 1 ? 120 : n === 2 ? 104 : 84;
  return (
    <span className="flex items-end overflow-hidden px-1 pt-2 max-sm:[zoom:0.72]" aria-hidden>
      {shown.map((s, i) => (
        <span key={s.id} className={i ? "-ml-1" : undefined} style={{ marginBottom: -size * 0.28 }}>
          <Avatar
            avatar={s.avatar}
            name=""
            size={size}
            state={i === shown.length - 1 ? "raised" : "idle"}
            showBadge={false}
            bobOffset={i * 0.7}
          />
        </span>
      ))}
    </span>
  );
}
