"use client";

import type { ReactNode } from "react";
import { seats, TABLE } from "@/lib/seats";
import { Avatar } from "@/components/avatars/avatar";
import { Emote } from "@/components/avatars/emote";
import type { StudentEmote } from "@/lib/session/emotes";
import type { AvatarSpec, AvatarState } from "@/lib/students/types";
import { cn } from "@/lib/utils";

export type TableStudent = {
  id: string;
  name: string;
  avatar: AvatarSpec;
  state?: AvatarState;
  emote?: StudentEmote | null;
};

/** Rings of the round rug: how far each reaches past the table, and its colour. */
const RUG: [number, string][] = [
  [210, "#8e2836"],
  [204, "#f0bd55"],
  [186, "#8e2836"],
  [174, "#b23a42"],
];

/** An ellipse round the origin with stepped pixel edges, 6 units to the pixel. */
function pixelOval(rx: number, ry: number, px = 6) {
  const rows = Math.round(ry / px);
  let d = "";
  for (let j = -rows; j < rows; j++) {
    const half = Math.round((rx * Math.sqrt(Math.max(0, 1 - ((j + 0.5) / rows) ** 2))) / px) * px;
    d += `M${-half} ${j * px}H${half}v${px}H${-half}z`;
  }
  return d;
}

/**
 * Teacher's-eye view of the oval table, on a rug on the library floor.
 * Click handling is optional (live session).
 */
export function HarknessTable({
  students,
  avatarSize = 76,
  onStudentClick,
  isClickable,
  className,
  spotlightId,
  children,
}: {
  students: TableStudent[];
  avatarSize?: number;
  onStudentClick?: (id: string) => void;
  isClickable?: (s: TableStudent) => boolean;
  className?: string;
  /** The student the Teacher is talking with; everyone else fades back. */
  spotlightId?: string;
  children?: ReactNode;
}) {
  const positions = seats(students.length);

  return (
    <div data-table className={cn("relative isolate aspect-[16/9] w-full select-none", className)}>
      <svg viewBox="0 0 1600 900" className="absolute inset-0 h-full w-full overflow-visible" shapeRendering="crispEdges" aria-hidden preserveAspectRatio="none">
        <g transform={`translate(${TABLE.cx * 1600} ${TABLE.cy * 900})`}>
          {RUG.map(([grow, fill]) => (
            <path key={grow} d={pixelOval(TABLE.rx * 1600 + grow, TABLE.ry * 900 + grow * 0.8)} fill={fill} />
          ))}
          <path d={pixelOval(TABLE.rx * 1600 + 6, TABLE.ry * 900 + 6)} transform="translate(0 24)" fill="#2b1519" />
          <path d={pixelOval(TABLE.rx * 1600 + 6, TABLE.ry * 900 + 6)} fill="#2b1519" />
          <path d={pixelOval(TABLE.rx * 1600, TABLE.ry * 900)} fill="var(--table-edge)" />
          <path d={pixelOval(TABLE.rx * 1600 - 12, TABLE.ry * 900 - 12)} fill="var(--table)" />
          <path d={pixelOval(TABLE.rx * 1600 - 42, TABLE.ry * 900 - 36)} fill="var(--table-edge)" />
          <path d={pixelOval(TABLE.rx * 1600 - 48, TABLE.ry * 900 - 42)} fill="var(--table)" />
        </g>
      </svg>

      {students.map((s, i) => {
        const p = positions[i];
        const clickable = onStudentClick && (isClickable ? isClickable(s) : true);
        const content = (
          <>
            <span className="relative">
              {s.emote && (
                <span key={s.emote.name} className="emote" style={{ "--emote-delay": `${(i % 3) * 90}ms` } as React.CSSProperties}>
                  <Emote name={s.emote.name} label={s.emote.label} size={54 * p.scale} />
                </span>
              )}
              <Avatar avatar={s.avatar} state={s.state ?? "idle"} size={avatarSize * p.scale} name={s.name} bobOffset={i * 0.7} showBadge={false} showBubble={false} />
            </span>
            <span className={cn("mt-0.5 px-1.5 text-small", s.id === spotlightId ? "bg-ink font-medium text-paper" : "bg-panel text-ink")}>{s.name}</span>
          </>
        );
        return (
          <div
            key={s.id}
            className={cn(
              "absolute flex -translate-x-1/2 -translate-y-[78%] flex-col items-center transition-opacity duration-150",
              spotlightId && s.id !== spotlightId && "opacity-55",
            )}
            style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, zIndex: p.z }}
          >
            {clickable ? (
              <button
                type="button"
                onClick={() => onStudentClick!(s.id)}
                className="flex cursor-pointer flex-col items-center p-1 max-sm:[zoom:0.72] transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-focus"
                aria-label={`Call on ${s.name}`}
                title={`Call on ${s.name}`}
              >
                {content}
              </button>
            ) : (
              <div className="flex flex-col items-center p-1 max-sm:[zoom:0.72]" title={s.name}>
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
