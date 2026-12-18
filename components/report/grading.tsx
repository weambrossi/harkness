"use client";

import { useEffect, useState } from "react";
import { Avatar } from "@/components/avatars/avatar";
import { Emote } from "@/components/avatars/emote";
import { Panel } from "@/components/shell/page-container";
import { lineAt, loadingLines } from "@/lib/scoring/loadingLines";
import type { AvatarSpec } from "@/lib/students/types";

export type GradingStudent = { id: string; name: string; avatar: AvatarSpec };

/** The wait while a class is scored: the students mull it over, one line at a time. */
export function Grading({ students, askers }: { students: GradingStudent[]; askers: string[] }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const t = setInterval(() => setElapsed(Date.now() - started), 250);
    return () => clearInterval(t);
  }, []);

  const lines = loadingLines(students, askers);
  const index = lineAt(elapsed, lines.length);
  const line = lines[index];

  return (
    <Panel className="flex flex-col items-center gap-6 px-6 pb-16 pt-24 text-center">
      <p className="sr-only" role="status">
        Grading your class. The report opens by itself.
      </p>
      <ul className="flex flex-wrap items-end justify-center gap-x-5 gap-y-14" aria-hidden>
        {students.map((s, i) => {
          const about = line.studentId === s.id;
          return (
            <li key={s.id} className="relative">
              {(about || !line.studentId) && (
                <span key={about ? "about" : "all"} className="emote" style={{ "--emote-delay": `${i * 70}ms` } as React.CSSProperties}>
                  <Emote name={about ? (askers.includes(s.id) ? "question" : "smile") : "dots"} size={36} />
                </span>
              )}
              <Avatar avatar={s.avatar} state={about ? "confused" : "thinking"} name={s.name} size={64} bobOffset={i * 0.7} showBadge={false} showBubble={false} />
            </li>
          );
        })}
      </ul>
      <div aria-hidden className="flex min-h-20 items-center">
        <p key={index} className="anim-fade text-h1 text-ink">
          {line.text}…
        </p>
      </div>
      <p className="text-body text-ink-muted" aria-hidden>
        {elapsed > 45_000 ? "This one's taking longer than usual. It's still going, and your class is saved." : "Your report opens by itself when it's ready."}
      </p>
    </Panel>
  );
}
