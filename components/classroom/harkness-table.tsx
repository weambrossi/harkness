"use client";

import type { ReactNode } from "react";
import { seats, TABLE } from "@/lib/seats";
import { Avatar } from "@/components/avatars/avatar";
import type { AvatarSpec, AvatarState } from "@/lib/students/types";
import { cn } from "@/lib/utils";

export type TableStudent = {
  id: string;
  name: string;
  avatar: AvatarSpec;
  state?: AvatarState;
};

/**
 * Teacher's-eye view of the oval table on the graph paper. No illustrated room:
 * the graph paper is the room. Click handling is optional (live session).
 */
export function HarknessTable({
  students,
  avatarSize = 76,
  onStudentClick,
  isClickable,
  className,
  children,
}: {
  students: TableStudent[];
  avatarSize?: number;
  onStudentClick?: (id: string) => void;
  isClickable?: (s: TableStudent) => boolean;
  className?: string;
  children?: ReactNode;
}) {
  const positions = seats(students.length);

  return (
    <div className={cn("relative isolate aspect-[16/9] w-full select-none", className)}>
      <svg viewBox="0 0 1600 900" className="absolute inset-0 h-full w-full" aria-hidden preserveAspectRatio="none">
        <ellipse
          cx={TABLE.cx * 1600}
          cy={TABLE.cy * 900 + 10}
          rx={TABLE.rx * 1600}
          ry={TABLE.ry * 900}
          fill="rgb(0 0 0 / 0.05)"
        />
        <ellipse
          cx={TABLE.cx * 1600}
          cy={TABLE.cy * 900}
          rx={TABLE.rx * 1600}
          ry={TABLE.ry * 900}
          fill="var(--panel)"
          stroke="var(--line)"
          strokeWidth="2"
        />
        <ellipse
          cx={TABLE.cx * 1600}
          cy={TABLE.cy * 900}
          rx={TABLE.rx * 1600 - 28}
          ry={TABLE.ry * 900 - 18}
          fill="none"
          stroke="var(--line)"
          strokeWidth="1.5"
        />
      </svg>

      {students.map((s, i) => {
        const p = positions[i];
        const clickable = onStudentClick && (isClickable ? isClickable(s) : true);
        const content = (
          <>
            <Avatar avatar={s.avatar} state={s.state ?? "idle"} size={avatarSize * p.scale} name={s.name} bobOffset={i * 0.7} />
            <span className="mt-0.5 rounded-sm bg-panel/80 px-1.5 text-small text-ink-muted">{s.name}</span>
          </>
        );
        return (
          <div
            key={s.id}
            className="absolute flex -translate-x-1/2 -translate-y-[78%] flex-col items-center"
            style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, zIndex: p.z }}
          >
            {clickable ? (
              <button
                type="button"
                onClick={() => onStudentClick!(s.id)}
                className="flex cursor-pointer flex-col items-center rounded-lg p-1 transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-focus"
                aria-label={`Call on ${s.name}`}
                title={`Call on ${s.name}`}
              >
                {content}
              </button>
            ) : (
              <div className="flex flex-col items-center p-1" title={s.name}>
                {content}
              </div>
            )}
          </div>
        );
      })}
      {children}
    </div>
  );
}
