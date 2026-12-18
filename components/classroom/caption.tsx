import { cn } from "@/lib/utils";
import type { MicStatus } from "./use-speech";

const MIC_STATUS: Record<MicStatus, string> = {
  off: "",
  starting: "Starting the microphone…",
  listening: "Listening. Just talk.",
  hearing: "Hearing you…",
  transcribing: "Hearing you…",
  paused: "Mic paused while a student talks.",
};

/** Lights up while the mic can hear the Teacher. */
export function MicDot({ status }: { status: MicStatus }) {
  if (status === "off") return null;
  return <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0", status === "hearing" ? "anim-pulse bg-danger" : status === "paused" ? "bg-line" : "bg-ink-faint")} />;
}

/** Live captions of what the Teacher says to the whole class. */
export function Caption({ interim, lastLine, mic }: { interim: string; lastLine?: string; mic: MicStatus }) {
  const text = interim || lastLine;
  if (!text && mic === "off") return null;
  return (
    <div className="mb-3 w-fit max-w-full bg-panel px-3 py-2">
      <p className="flex items-center gap-2 text-small text-ink-muted">
        <MicDot status={mic} />
        {text ? (
          <span>
            <span className="font-medium text-ink">You</span>, to the class
          </span>
        ) : (
          <span role="status">{MIC_STATUS[mic]}</span>
        )}
      </p>
      {/* Anchored to the end, so the newest words are always in view. */}
      {text && (
        <div className="flex max-h-[50px] flex-col justify-end overflow-hidden">
          <p className={cn("text-body", interim && "text-ink-muted")}>{text}</p>
        </div>
      )}
    </div>
  );
}
